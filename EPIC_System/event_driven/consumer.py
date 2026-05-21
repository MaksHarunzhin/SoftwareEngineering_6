"""
EPIC System — Event Consumer
Запускает два потребителя в отдельных потоках:

  AuditConsumer        — очередь epic.audit        (binding: #)
                         Логирует ВСЕ события системы.

  NotificationConsumer — очередь epic.notifications (binding: patient.*, medical_record.*)
                         Имитирует отправку уведомлений при изменениях,
                         затрагивающих пациентов, и инвалидирует Redis-кэш
                         (логируется как print, реальный Redis здесь не нужен).
"""

import json
import threading
import pika

RABBITMQ_HOST = "localhost"
RABBITMQ_PORT = 5672
RABBITMQ_USER = "epic_user"
RABBITMQ_PASS = "epic_pass"
EXCHANGE_NAME  = "epic.events"


def make_channel() -> tuple[pika.BlockingConnection, pika.channel.Channel]:
    credentials = pika.PlainCredentials(RABBITMQ_USER, RABBITMQ_PASS)
    connection  = pika.BlockingConnection(
        pika.ConnectionParameters(host=RABBITMQ_HOST, port=RABBITMQ_PORT,
                                  credentials=credentials)
    )
    channel = connection.channel()
    channel.exchange_declare(
        exchange=EXCHANGE_NAME,
        exchange_type="topic",
        durable=True,
    )
    channel.basic_qos(prefetch_count=1)
    return connection, channel


# ---------------------------------------------------------------------------
# AuditConsumer
# ---------------------------------------------------------------------------

def on_audit_message(ch, method, properties, body: bytes) -> None:
    try:
        event = json.loads(body.decode())
    except Exception:
        event = {"raw": body.decode()}

    print(
        f"[AUDIT] event_type={event.get('event_type', '?')} "
        f"| correlation_id={event.get('correlation_id', '?')} "
        f"| timestamp={event.get('timestamp', '?')}"
    )
    ch.basic_ack(delivery_tag=method.delivery_tag)


def run_audit_consumer() -> None:
    connection, channel = make_channel()

    channel.queue_declare(queue="epic.audit", durable=True)
    channel.queue_bind(
        exchange=EXCHANGE_NAME,
        queue="epic.audit",
        routing_key="#",
    )

    print("[AuditConsumer] Ожидание событий на epic.audit (binding: #)...")
    channel.basic_consume(queue="epic.audit", on_message_callback=on_audit_message)
    channel.start_consuming()


# ---------------------------------------------------------------------------
# NotificationConsumer
# ---------------------------------------------------------------------------

NOTIFICATION_BINDINGS = ["patient.*", "medical_record.*"]


def on_notification_message(ch, method, properties, body: bytes) -> None:
    try:
        event = json.loads(body.decode())
    except Exception:
        event = {"raw": body.decode()}

    event_type = event.get("event_type", "unknown")
    data        = event.get("data", {})

    if event_type == "patient.registered":
        patient_id = data.get("patient_id")
        name       = f"{data.get('last_name')} {data.get('first_name')}"
        print(f"[NOTIFICATION] Новый пациент #{patient_id} — {name}. Уведомление администратору отправлено.")

    elif event_type == "medical_record.created":
        record_id  = data.get("record_id")
        patient_id = data.get("patient_id")
        diagnosis  = data.get("diagnosis", "")
        print(
            f"[NOTIFICATION] Запись #{record_id} создана для пациента #{patient_id}. "
            f"Диагноз: {diagnosis}"
        )
        # CQRS: инвалидация read-модели (Redis-кэш)
        cache_keys = [
            f"record:{record_id}",
            f"patient:{patient_id}:records",
        ]
        print(f"[CACHE_INVALIDATE] Удаляем ключи Redis: {cache_keys}")

    elif event_type == "patient.record_added":
        patient_id = data.get("patient_id")
        record_id  = data.get("record_id")
        print(f"[NOTIFICATION] Пациенту #{patient_id} добавлена запись #{record_id}.")
        print(f"[CACHE_INVALIDATE] Удаляем ключ Redis: patient:{patient_id}:records")

    else:
        print(f"[NOTIFICATION] Получено событие: {event_type}")

    ch.basic_ack(delivery_tag=method.delivery_tag)


def run_notification_consumer() -> None:
    connection, channel = make_channel()

    channel.queue_declare(queue="epic.notifications", durable=True)
    for binding_key in NOTIFICATION_BINDINGS:
        channel.queue_bind(
            exchange=EXCHANGE_NAME,
            queue="epic.notifications",
            routing_key=binding_key,
        )

    print(
        f"[NotificationConsumer] Ожидание событий на epic.notifications "
        f"(bindings: {NOTIFICATION_BINDINGS})..."
    )
    channel.basic_consume(queue="epic.notifications", on_message_callback=on_notification_message)
    channel.start_consuming()


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def main() -> None:
    t_audit = threading.Thread(target=run_audit_consumer, daemon=True)
    t_notif = threading.Thread(target=run_notification_consumer, daemon=True)

    t_audit.start()
    t_notif.start()

    print("[Consumer] Оба потребителя запущены. Нажмите Ctrl+C для остановки.")
    try:
        t_audit.join()
        t_notif.join()
    except KeyboardInterrupt:
        print("\n[Consumer] Остановка.")


if __name__ == "__main__":
    main()
