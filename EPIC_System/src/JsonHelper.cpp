#include "JsonHelper.hpp"

namespace EPIC {
userver::formats::json::Value UserToJson(const User& user) {
  userver::formats::json::ValueBuilder builder;
  builder["id"] = user.id;
  builder["login"] = user.login;
  builder["first_name"] = user.firstName;
  builder["last_name"] = user.lastName;
  builder["role"] = user.role;
  return builder.ExtractValue();
}

userver::formats::json::Value PatientToJson(const Patient& patient) {
  userver::formats::json::ValueBuilder builder;
  builder["id"] = patient.id;
  builder["first_name"] = patient.firstName;
  builder["last_name"] = patient.lastName;
  builder["middle_name"] = patient.middleName;
  builder["birth_date"] = patient.birthDate;
  builder["policy_number"] = patient.policyNumber;
  builder["phone"] = patient.phone;
  return builder.ExtractValue();
}

userver::formats::json::Value RecordToJson(const MedicalRecord& record) {
  userver::formats::json::ValueBuilder builder;
  builder["id"] = record.id;
  builder["patient_id"] = record.patientId;
  builder["doctor_id"] = record.doctorId;
  builder["date"] = record.date;
  builder["diagnosis"] = record.diagnosis;
  builder["treatment"] = record.treatment;
  builder["notes"] = record.notes;
  return builder.ExtractValue();
}
}  // namespace EPIC
