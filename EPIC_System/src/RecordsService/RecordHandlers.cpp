#include "RecordHandlers.hpp"

#include "../AuthHelper.hpp"
#include "../DTO.hpp"
#include "../JsonHelper.hpp"

#include <userver/formats/json/serialize.hpp>
#include <userver/server/http/http_status.hpp>

namespace EPIC::RecordsService
{

using namespace std;

namespace
{

int ParseInt(const string& s)
{
  if (s.empty())
  {
    return -1;
  }
  int result = 0;
  for (char c : s)
  {
    if (c < '0' || c > '9')
    {
      return -1;
    }
    result = result * 10 + (c - '0');
  }
  return result;
}

MedicalRecord RowToRecord(const auto& row)
{
  MedicalRecord record;
  record.id = std::to_string(row[0].template As<int>());
  record.patientId = std::to_string(row[1].template As<int>());
  record.doctorId = std::to_string(row[2].template As<int>());
  record.date = row[3].template As<string>();
  record.diagnosis = row[4].template As<string>();
  record.treatment = row[5].template As<string>();
  record.notes = row[6].template As<string>();
  return record;
}

const string kSelectRecord =
    "SELECT id, patient_id, doctor_id, date::text, "
    "diagnosis, treatment, notes FROM records";

}

string RecordsHandler::HandleRequestThrow(
    const userver::server::http::HttpRequest& req,
    userver::server::request::RequestContext&) const
{

  string doctorIdStr = RequireAuth(req);
  int doctorId = ParseInt(doctorIdStr);

  if (req.GetMethod() == userver::server::http::HttpMethod::kPost)
  {
    auto body = userver::formats::json::FromString(req.RequestBody());
    int patientId = body["patient_id"].As<int>(0);
    string date = body["date"].As<string>("");
    string diagnosis = body["diagnosis"].As<string>("");
    string treatment = body["treatment"].As<string>("");
    string notes = body["notes"].As<string>("");

    if (patientId == 0 || diagnosis.empty())
    {
      req.SetResponseStatus(userver::server::http::HttpStatus::kBadRequest);
      return R"({"error":"patient_id and diagnosis are required"})";
    }

    auto check = postgre_db->Execute(
        userver::storages::postgres::ClusterHostType::kMaster,
        "SELECT 1 FROM patients WHERE id = $1", patientId);
    if (check.IsEmpty())
    {
      req.SetResponseStatus(userver::server::http::HttpStatus::kNotFound);
      return R"({"error":"Patient not found"})";
    }

    auto res = postgre_db->Execute(
        userver::storages::postgres::ClusterHostType::kMaster,
        "INSERT INTO records(patient_id, doctor_id, date, diagnosis, treatment, notes) "
        "VALUES($1,$2,$3::date,$4,$5,$6) "
        "RETURNING id, patient_id, doctor_id, date::text, diagnosis, treatment, notes",
        patientId, doctorId, date, diagnosis, treatment, notes);

    redis_client_->Del(
        {string("patient:") + to_string(patientId) + ":records"},
        redis_cc_).Get();

    req.SetResponseStatus(userver::server::http::HttpStatus::kCreated);
    return userver::formats::json::ToString(RecordToJson(RowToRecord(res[0])));
  }

  if (req.HasArg("patient_id"))
  {
    int patientId = ParseInt(req.GetArg("patient_id"));
    if (patientId < 0)
    {
      req.SetResponseStatus(userver::server::http::HttpStatus::kBadRequest);
      return R"({"error":"Invalid patient_id"})";
    }

    auto res = postgre_db->Execute(
        userver::storages::postgres::ClusterHostType::kMaster,
        kSelectRecord + " WHERE patient_id = $1 ORDER BY date DESC",
        patientId);

    userver::formats::json::ValueBuilder arr(userver::formats::json::Type::kArray);
    for (const auto& row : res)
    {
      arr.PushBack(RecordToJson(RowToRecord(row)));
    }
    return userver::formats::json::ToString(arr.ExtractValue());
  }

  req.SetResponseStatus(userver::server::http::HttpStatus::kBadRequest);
  return R"({"error":"Provide 'patient_id' or POST to create"})";
}

string RecordByIdHandler::HandleRequestThrow(
    const userver::server::http::HttpRequest& req,
    userver::server::request::RequestContext&) const
{
  RequireAuth(req);

  int recordId = ParseInt(req.GetPathArg("id"));
  if (recordId < 0)
  {
    req.SetResponseStatus(userver::server::http::HttpStatus::kBadRequest);
    return R"({"error":"Invalid id"})";
  }

  const string cacheKey = string("record:") + to_string(recordId);

  auto cached = redis_client_->Get(cacheKey, redis_cc_).Get();
  if (cached)
  {
    req.GetHttpResponse().SetHeader(
        string("X-Cache"), string("HIT"));
    return *cached;
  }

  req.GetHttpResponse().SetHeader(string("X-Cache"), string("MISS"));

  auto res = postgre_db->Execute(
      userver::storages::postgres::ClusterHostType::kMaster,
      kSelectRecord + " WHERE id = $1", recordId);

  if (res.IsEmpty())
  {
    req.SetResponseStatus(userver::server::http::HttpStatus::kNotFound);
    return R"({"error":"Record not found"})";
  }

  string json =
      userver::formats::json::ToString(RecordToJson(RowToRecord(res[0])));

  redis_client_->Setex(cacheKey, std::chrono::seconds(3600), json, redis_cc_).Get();

  return json;
}

string PatientRecordsHandler::HandleRequestThrow(
    const userver::server::http::HttpRequest& req,
    userver::server::request::RequestContext&) const
{
  string doctorIdStr = RequireAuth(req);
  int doctorId = ParseInt(doctorIdStr);

  int patientId = ParseInt(req.GetPathArg("id"));
  if (patientId < 0)
  {
    req.SetResponseStatus(userver::server::http::HttpStatus::kBadRequest);
    return R"({"error":"Invalid id"})";
  }

  auto check = postgre_db->Execute(
      userver::storages::postgres::ClusterHostType::kMaster,
      "SELECT 1 FROM patients WHERE id = $1", patientId);
  if (check.IsEmpty())
  {
    req.SetResponseStatus(userver::server::http::HttpStatus::kNotFound);
    return R"({"error":"Patient not found"})";
  }

  const string listKey =
      string("patient:") + to_string(patientId) + ":records";

  if (req.GetMethod() == userver::server::http::HttpMethod::kPost)
  {
    auto body = userver::formats::json::FromString(req.RequestBody());
    string date = body["date"].As<string>("");
    string diagnosis = body["diagnosis"].As<string>("");
    string treatment = body["treatment"].As<string>("");
    string notes = body["notes"].As<string>("");

    if (diagnosis.empty())
    {
      req.SetResponseStatus(userver::server::http::HttpStatus::kBadRequest);
      return R"({"error":"diagnosis is required"})";
    }

    auto res = postgre_db->Execute(
        userver::storages::postgres::ClusterHostType::kMaster,
        "INSERT INTO records(patient_id, doctor_id, date, diagnosis, treatment, notes) "
        "VALUES($1,$2,$3::date,$4,$5,$6) "
        "RETURNING id, patient_id, doctor_id, date::text, diagnosis, treatment, notes",
        patientId, doctorId, date, diagnosis, treatment, notes);

    redis_client_->Del({listKey}, redis_cc_).Get();

    req.SetResponseStatus(userver::server::http::HttpStatus::kCreated);
    return userver::formats::json::ToString(RecordToJson(RowToRecord(res[0])));
  }

  auto cached = redis_client_->Get(listKey, redis_cc_).Get();
  if (cached)
  {
    req.GetHttpResponse().SetHeader(
        string("X-Cache"), string("HIT"));
    return *cached;
  }

  req.GetHttpResponse().SetHeader(string("X-Cache"), string("MISS"));

  auto res = postgre_db->Execute(
      userver::storages::postgres::ClusterHostType::kMaster,
      kSelectRecord + " WHERE patient_id = $1 ORDER BY date DESC",
      patientId);

  userver::formats::json::ValueBuilder arr(userver::formats::json::Type::kArray);
  for (const auto& row : res)
  {
    arr.PushBack(RecordToJson(RowToRecord(row)));
  }
  string json = userver::formats::json::ToString(arr.ExtractValue());

  redis_client_->Setex(listKey, std::chrono::seconds(60), json, redis_cc_).Get();

  return json;
}

}
