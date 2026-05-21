#include "AuthHandlers.hpp"

#include "../AuthHelper.hpp"
#include "../JsonHelper.hpp"
#include "../RateLimiter.hpp"
#include "../Storage.hpp"

#include <userver/formats/json/serialize.hpp>
#include <userver/server/http/http_status.hpp>
#include <userver/storages/postgres/cluster.hpp>

namespace EPIC::UserService
{
using namespace std;

string RegisterHandler::HandleRequestThrow(
    const userver::server::http::HttpRequest& req,
    userver::server::request::RequestContext&) const
{

  if (!CheckRateLimit(redis_client_, redis_cc_, req,
                      "register", GetClientIp(req), 10, 60))
  {
    req.SetResponseStatus(userver::server::http::HttpStatus::kTooManyRequests);
    return R"({"error":"Too many registration attempts. Try again later."})";
  }

  auto body = userver::formats::json::FromString(req.RequestBody());
  string login = body["login"].As<string>("");
  string password = body["password"].As<string>("");
  string firstName = body["first_name"].As<string>("");
  string lastName = body["last_name"].As<string>("");
  string role = body["role"].As<string>("doctor");

  if (login.empty() || password.empty())
  {
    req.SetResponseStatus(userver::server::http::HttpStatus::kBadRequest);
    return R"({"error":"login and password are required"})";
  }
  if (role != "doctor" && role != "nurse" && role != "admin")
  {
    req.SetResponseStatus(userver::server::http::HttpStatus::kBadRequest);
    return R"({"error":"role must be one of: doctor, nurse, admin"})";
  }

  auto check = postgre_db->Execute(
      userver::storages::postgres::ClusterHostType::kMaster,
      "SELECT 1 FROM users WHERE login = $1", login);
  if (!check.IsEmpty())
  {
    req.SetResponseStatus(userver::server::http::HttpStatus::kConflict);
    return R"({"error":"User with this login already exists"})";
  }

  auto res = postgre_db->Execute(
      userver::storages::postgres::ClusterHostType::kMaster,
      "INSERT INTO users(login, password, first_name, last_name, role) "
      "VALUES($1, $2, $3, $4, $5) RETURNING id",
      login, password, firstName, lastName, role);

  int id = res[0][0].As<int>();
  req.SetResponseStatus(userver::server::http::HttpStatus::kCreated);
  userver::formats::json::ValueBuilder resp;
  resp["id"] = id;
  resp["login"] = login;
  return userver::formats::json::ToString(resp.ExtractValue());
}

string LoginHandler::HandleRequestThrow(
    const userver::server::http::HttpRequest& req,
    userver::server::request::RequestContext&) const
{

  if (!CheckRateLimit(redis_client_, redis_cc_, req,
                      "login", GetClientIp(req), 5, 60))
  {
    req.SetResponseStatus(userver::server::http::HttpStatus::kTooManyRequests);
    return R"({"error":"Too many login attempts. Try again later."})";
  }

  auto body = userver::formats::json::FromString(req.RequestBody());
  string login = body["login"].As<string>("");
  string password = body["password"].As<string>("");

  auto res = postgre_db->Execute(
      userver::storages::postgres::ClusterHostType::kMaster,
      "SELECT id, role FROM users WHERE login = $1 AND password = $2",
      login, password);

  if (res.IsEmpty())
  {
    req.SetResponseStatus(userver::server::http::HttpStatus::kUnauthorized);
    return R"({"error":"Invalid login or password"})";
  }

  int userId = res[0][0].As<int>();
  string role = res[0][1].As<string>();

  string token = Storage::Instance().CreateSession(to_string(userId));

  userver::formats::json::ValueBuilder resp;
  resp["token"] = token;
  resp["user_id"] = userId;
  resp["role"] = role;
  return userver::formats::json::ToString(resp.ExtractValue());
}

string LogoutHandler::HandleRequestThrow(
    const userver::server::http::HttpRequest& req,
    userver::server::request::RequestContext&) const
{
  RequireAuth(req);
  const string& auth = req.GetHeader("Authorization");
  Storage::Instance().DeleteSession(auth.substr(7));
  return R"({"message":"Logged out"})";
}

}
