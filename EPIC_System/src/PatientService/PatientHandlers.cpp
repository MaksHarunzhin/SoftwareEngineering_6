#include "PatientHandlers.hpp"

#include "../AuthHelper.hpp"
#include "../DTO.hpp"
#include "../JsonHelper.hpp"

#include <userver/formats/json/serialize.hpp>
#include <userver/server/http/http_status.hpp>

namespace EPIC::PatientService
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

Patient RowToPatient(const auto& row)
{
  Patient patient;
  patient.id = std::to_string(row[0].template As<int>());
  patient.firstName = row[1].template As<string>();
  patient.lastName = row[2].template As<string>();
  patient.middleName = row[3].template As<string>();
  patient.birthDate = row[4].template As<string>();
  patient.policyNumber = row[5].template As<string>();
  patient.phone = row[6].template As<string>();
  return patient;
}

}

string PatientsHandler::HandleRequestThrow(
    const userver::server::http::HttpRequest& req,
    userver::server::request::RequestContext&) const
{
  RequireAuth(req);

  if (req.GetMethod() == userver::server::http::HttpMethod::kPost)
  {
    auto body = userver::formats::json::FromString(req.RequestBody());
    string firstName = body["first_name"].As<string>("");
    string lastName = body["last_name"].As<string>("");
    string middleName = body["middle_name"].As<string>("");
    string birthDate = body["birth_date"].As<string>("");
    string policyNumber = body["policy_number"].As<string>("");
    string phone = body["phone"].As<string>("");

    if (firstName.empty() || lastName.empty())
    {
      req.SetResponseStatus(userver::server::http::HttpStatus::kBadRequest);
      return R"({"error":"first_name and last_name are required"})";
    }

    auto res = postgre_db->Execute(
        userver::storages::postgres::ClusterHostType::kMaster,
        "INSERT INTO patients(first_name, last_name, middle_name, "
        "birth_date, policy_number, phone) "
        "VALUES($1,$2,$3,$4::date,$5,$6) "
        "RETURNING id, first_name, last_name, middle_name, "
        "birth_date::text, policy_number, phone",
        firstName, lastName, middleName, birthDate, policyNumber, phone);

    req.SetResponseStatus(userver::server::http::HttpStatus::kCreated);
    return userver::formats::json::ToString(PatientToJson(RowToPatient(res[0])));
  }

  if (req.HasArg("name"))
  {
    string mask = "%" + req.GetArg("name") + "%";
    auto res = postgre_db->Execute(
        userver::storages::postgres::ClusterHostType::kMaster,
        "SELECT id, first_name, last_name, middle_name, "
        "birth_date::text, policy_number, phone FROM patients "
        "WHERE lower(first_name)  LIKE lower($1) "
        "   OR lower(last_name)   LIKE lower($1) "
        "   OR lower(middle_name) LIKE lower($1)",
        mask);

    userver::formats::json::ValueBuilder arr(userver::formats::json::Type::kArray);
    for (const auto& row : res)
    {
      arr.PushBack(PatientToJson(RowToPatient(row)));
    }
    return userver::formats::json::ToString(arr.ExtractValue());
  }

  req.SetResponseStatus(userver::server::http::HttpStatus::kBadRequest);
  return R"({"error":"Provide 'name' query parameter or POST to register"})";
}

string PatientByIdHandler::HandleRequestThrow(
    const userver::server::http::HttpRequest& req,
    userver::server::request::RequestContext&) const
{
  RequireAuth(req);

  int patientId = ParseInt(req.GetPathArg("id"));
  if (patientId < 0)
  {
    req.SetResponseStatus(userver::server::http::HttpStatus::kBadRequest);
    return R"({"error":"Invalid id"})";
  }

  const string cacheKey = "patient:" + to_string(patientId);

  auto cached = redis_client_->Get(cacheKey, redis_cc_).Get();
  if (cached)
  {

    req.GetHttpResponse().SetHeader(string("X-Cache"), string("HIT"));
    return *cached;
  }

  req.GetHttpResponse().SetHeader(string("X-Cache"), string("MISS"));

  auto res = postgre_db->Execute(
      userver::storages::postgres::ClusterHostType::kMaster,
      "SELECT id, first_name, last_name, middle_name, "
      "birth_date::text, policy_number, phone FROM patients WHERE id = $1",
      patientId);

  if (res.IsEmpty())
  {
    req.SetResponseStatus(userver::server::http::HttpStatus::kNotFound);
    return R"({"error":"Patient not found"})";
  }

  string json =
      userver::formats::json::ToString(PatientToJson(RowToPatient(res[0])));

  redis_client_->Setex(cacheKey, std::chrono::seconds(300), json, redis_cc_).Get();

  return json;
}

}
