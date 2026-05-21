"""
EPIC System — Event Producer
Публикует события в RabbitMQ через topic exchange 'epic.events'.

Routing keys:
  user.registered        — новый пользователь зарегистрирован
  patient.registered     — новый пациент зарегистрирован
  medical_record.created — создана медицинская запись
  patient.record_added   — запись привязана к пациенту
"""

import json
import uuid
import time
import pika
from datetime import datetime, timezone

RABBITMQ_HOST = "localhost"
RABBITMQ_PORT = 5672
RABBITMQ_USER = "epic_user"
RABBITMQ_PASS = "epic_pass"
EXCHANGE_NAME  = "epic.events"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def build_message(event_type: str, data: dict) -> str:
    return json.dumps({
        "event_type":      event_type,
        "timestamp":       utc_now(),
        "correlation_id":  str(uuid.uuid4()),
        "source":          "epic-system",
        "data":            data,
    }, ensure_ascii=False)


def publish(channel, routing_key: str, body: str) -> None:
    channel.basic_publish(
        exchange=EXCHANGE_NAME,
        routing_key=routing_key,
        body=body.encode(),
        properties=pika.BasicProperties(
            delivery_mode=2,          # persistent message
            content_type="application/json",
        ),
    )
    print(f"[PUBLISHED] {routing_key}: {body}")


def main() -> None:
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

    # --- user.registered ---
    publish(channel, "user.registered", build_message(
        "user.registered",
        {
            "user_id":    1,
            "login":      "dr.smith",
            "first_name": "John",
            "last_name":  "Smith",
            "role":       "doctor",
        },
    ))
    time.sleep(0.3)

    # --- patient.registered ---
    publish(channel, "patient.registered", build_message(
        "patient.registered",
        {
            "patient_id":    42,
            "first_name":    "Иван",
            "last_name":     "Иванов",
            "middle_name":   "Иванович",
            "birth_date":    "1980-05-15",
            "policy_number": "1234567890",
            "phone":         "+79001234567",
        },
    ))
    time.sleep(0.3)

    # --- medical_record.created ---
    publish(channel, "medical_record.created", build_message(
        "medical_record.created",
        {
            "record_id":  101,
            "patient_id": 42,
            "doctor_id":  1,
            "date":       "2026-05-20",
            "diagnosis":  "J06.9 — Острая инфекция верхних дыхательных путей",
            "treatment":  "Амоксициллин 500 мг 3 раза в сутки, 7 дней",
            "notes":      "Температура 38.2, жалобы на боль в горле",
        },
    ))
    time.sleep(0.3)

    # --- patient.record_added ---
    publish(channel, "patient.record_added", build_message(
        "patient.record_added",
        {
            "patient_id": 42,
            "record_id":  101,
            "doctor_id":  1,
            "added_at":   utc_now(),
        },
    ))

    connection.close()
    print("\n[DONE] Все события опубликованы.")


if __name__ == "__main__":
    main()
