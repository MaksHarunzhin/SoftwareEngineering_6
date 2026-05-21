#pragma once
#include "DTO.hpp"

#include <userver/formats/json/value.hpp>
#include <userver/formats/json/value_builder.hpp>

namespace EPIC {
userver::formats::json::Value UserToJson(const User& user);
userver::formats::json::Value PatientToJson(const Patient& patient);
userver::formats::json::Value RecordToJson(const MedicalRecord& record);
}  // namespace EPIC