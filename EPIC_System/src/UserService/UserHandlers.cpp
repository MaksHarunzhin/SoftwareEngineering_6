#include "UserHandlers.hpp"

#include "../AuthHelper.hpp"
#include "../DTO.hpp"
#include "../JsonHelper.hpp"

#include <userver/formats/json/serialize.hpp>
#include <userver/server/http/http_status.hpp>

namespace EPIC::UserService
{

using namespace std;

namespace
{

User RowToUser(const auto& row)
{
  User user;
  user.id = std::to_string(row[0].template As<int>());
  user.login = row[1].template As<string>();
  user.firstName = row[2].template As<string>();
  user.lastName = row[3].template As<string>();
  user.role = row[4].template As<string>();
  return user;
}

}

string UsersHandler::HandleRequestThrow(
    const userver::server::http::HttpRequest& req,
    userver::server::request::RequestContext&) const
{
  RequireAuth(req);

  if (req.HasArg("login"))
  {
    auto res = postgre_db->Execute(
        userver::storages::postgres::ClusterHostType::kMaster,
        "SELECT id, login, first_name, last_name, role "
        "FROM users WHERE login = $1",
        req.GetArg("login"));

    if (res.IsEmpty())
    {
      req.SetResponseStatus(userver::server::http::HttpStatus::kNotFound);
      return R"({"error":"User not found"})";
    }

    return userver::formats::json::ToString(UserToJson(RowToUser(res[0])));
  }

  if (req.HasArg("name"))
  {
    string mask = "%" + req.GetArg("name") + "%";
    auto res = postgre_db->Execute(
        userver::storages::postgres::ClusterHostType::kMaster,
        "SELECT id, login, first_name, last_name, role FROM users "
        "WHERE lower(first_name) LIKE lower($1) "
        "   OR lower(last_name)  LIKE lower($1)",
        mask);

    userver::formats::json::ValueBuilder arr(
        userver::formats::json::Type::kArray);
    for (const auto& row : res)
    {
      arr.PushBack(UserToJson(RowToUser(row)));
    }
    return userver::formats::json::ToString(arr.ExtractValue());
  }

  req.SetResponseStatus(userver::server::http::HttpStatus::kBadRequest);
  return R"({"error":"Provide 'login' or 'name' query parameter"})";
}

}
