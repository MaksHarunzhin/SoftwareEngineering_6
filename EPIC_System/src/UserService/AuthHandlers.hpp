#pragma once
#include <userver/components/component_context.hpp>
#include <userver/server/handlers/http_handler_base.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/redis/client.hpp>
#include <userver/storages/redis/component.hpp>

namespace EPIC::UserService
{

using namespace std;

class RegisterHandler final : public userver::server::handlers::HttpHandlerBase
{
 public:
  static constexpr string_view kName = "handler-register";

  RegisterHandler( const userver::components::ComponentConfig& config, const userver::components::ComponentContext& context)
      : HttpHandlerBase(config, context),
        postgre_db(context.FindComponent<userver::components::Postgres>("postgres-db").GetCluster()),
        redis_client_(context.FindComponent<userver::components::Redis>("redis-db").GetClient("epic-cache")) {}

  string HandleRequestThrow(
      const userver::server::http::HttpRequest&,
      userver::server::request::RequestContext&) const override;

 private:
  userver::storages::postgres::ClusterPtr postgre_db;
  userver::storages::redis::ClientPtr redis_client_;
  userver::storages::redis::CommandControl redis_cc_
  {
      std::chrono::seconds{1}, std::chrono::seconds{5}, 1};
};

class LoginHandler final : public userver::server::handlers::HttpHandlerBase
{
 public:
  static constexpr string_view kName = "handler-login";

  LoginHandler( const userver::components::ComponentConfig& config, const userver::components::ComponentContext& context)
      : HttpHandlerBase(config, context),
        postgre_db(context.FindComponent<userver::components::Postgres>("postgres-db").GetCluster()),
        redis_client_(context.FindComponent<userver::components::Redis>("redis-db").GetClient("epic-cache")) {}

  string HandleRequestThrow(
      const userver::server::http::HttpRequest&,
      userver::server::request::RequestContext&) const override;

 private:
  userver::storages::postgres::ClusterPtr postgre_db;
  userver::storages::redis::ClientPtr redis_client_;
  userver::storages::redis::CommandControl redis_cc_
  {
      std::chrono::seconds{1}, std::chrono::seconds{5}, 1};
};

class LogoutHandler final : public userver::server::handlers::HttpHandlerBase
{
 public:
  static constexpr string_view kName = "handler-logout";

  LogoutHandler( const userver::components::ComponentConfig& config, const userver::components::ComponentContext& context)
      : HttpHandlerBase(config, context) {}

  string HandleRequestThrow(
      const userver::server::http::HttpRequest&,
      userver::server::request::RequestContext&) const override;
};

}
