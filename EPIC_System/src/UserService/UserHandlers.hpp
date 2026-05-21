#pragma once
#include <userver/server/handlers/http_handler_base.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/components/component_context.hpp>

namespace EPIC::UserService
{
using namespace std;
class UsersHandler final : public userver::server::handlers::HttpHandlerBase
{
 public:
  static constexpr string_view kName = "handler-users";

  UsersHandler(const userver::components::ComponentConfig& config, const userver::components::ComponentContext& context)
      : HttpHandlerBase(config, context),
        postgre_db(context.FindComponent<userver::components::Postgres>("postgres-db").GetCluster()) {}

  string HandleRequestThrow(
      const userver::server::http::HttpRequest&,
      userver::server::request::RequestContext&) const override;

 private:
  userver::storages::postgres::ClusterPtr postgre_db;
};
}
