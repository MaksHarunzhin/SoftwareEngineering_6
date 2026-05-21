#pragma once

#include <chrono>
#include <string>

#include <userver/server/http/http_request.hpp>
#include <userver/storages/redis/client.hpp>

namespace EPIC
{

using namespace std;

inline bool CheckRateLimit(
    const userver::storages::redis::ClientPtr& redis,
    const userver::storages::redis::CommandControl& cc,
    const userver::server::http::HttpRequest& req,
    const string& scope,
    const string& identifier,
    int limit,
    int windowSec
)
{
  using namespace std::chrono;

  long long nowSec = duration_cast<seconds>(system_clock::now().time_since_epoch()).count();
  long long bucket = nowSec / windowSec;
  long long resetTs = (bucket + 1) * windowSec;

  const string key = "rl:" + scope + ":" + identifier + ":" + to_string(bucket);

  auto count = redis->Incr(key, cc).Get();

  if (count == 1)
  {
    redis->Expire(key, std::chrono::seconds(windowSec * 2), cc).Get();
  }

  long long remaining = max(0LL, static_cast<long long>(limit) - count);

  auto& resp = req.GetHttpResponse();
  resp.SetHeader(string("X-RateLimit-Limit"),     to_string(limit));
  resp.SetHeader(string("X-RateLimit-Remaining"), to_string(remaining));
  resp.SetHeader(string("X-RateLimit-Reset"),     to_string(resetTs));

  if (count > limit)
  {
    resp.SetHeader(string("Retry-After"), to_string(resetTs - nowSec));
    return false;
  }

  return true;
}

inline string GetClientIp(const userver::server::http::HttpRequest& req)
{
  const string& ip = req.GetHeader("X-Real-IP");
  return ip.empty() ? string("unknown") : ip;
}

}
