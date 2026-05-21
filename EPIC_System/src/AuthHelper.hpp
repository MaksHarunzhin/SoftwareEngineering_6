#pragma once
#include "Storage.hpp"

#include <userver/server/handlers/exceptions.hpp>
#include <userver/server/http/http_request.hpp>

namespace EPIC
{

inline bool StartsWith(const std::string& str, const std::string& prefix)
{
  if (str.size() < prefix.size())
  {
    return false;
  }
  for (size_t i = 0; i < prefix.size(); i++)
  {
    if (str[i] != prefix[i])
    {
      return false;
    }
  }
  return true;
}

inline std::string RequireAuth(const userver::server::http::HttpRequest& req)
{
  const std::string kBearer = "Bearer ";
  const std::string& auth = req.GetHeader("Authorization");

  if (!StartsWith(auth, kBearer))
  {
    throw userver::server::handlers::CustomHandlerException(
        userver::server::handlers::HandlerErrorCode::kUnauthorized,
        userver::server::handlers::ExternalBody{"Missing or invalid Authorization header"});
  }

  std::string token = auth.substr(kBearer.size());

  auto uid = Storage::Instance().ValidateSession(token);
  if (!uid)
  {
    throw userver::server::handlers::CustomHandlerException(
        userver::server::handlers::HandlerErrorCode::kUnauthorized,
        userver::server::handlers::ExternalBody{"Invalid or expired token"});
  }

  return *uid;
}

}
