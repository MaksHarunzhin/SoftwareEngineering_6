#pragma once
#include <userver/server/handlers/http_handler_base.hpp>
#include <userver/storages/postgres/cluster.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/redis/client.hpp>
#include <userver/storages/redis/component.hpp>
#include <userver/components/component_context.hpp>

namespace EPIC::PatientService
{
using namespace std;

class PatientsHandler final
    : public userver::server::handlers::HttpHandlerBase
    {
 public:
  static constexpr string_view kName = "handler-patients";

  PatientsHandler(const userver::components::ComponentConfig& config, const userver::components::ComponentContext& context)
      : HttpHandlerBase(config, context),
        postgre_db(context.FindComponent<userver::components::Postgres>("postgres-db").GetCluster()) {}

  string HandleRequestThrow(
      const userver::server::http::HttpRequest&,
      userver::server::request::RequestContext&) const override;

 private:
  userver::storages::postgres::ClusterPtr postgre_db;
};

class PatientByIdHandler final
    : public userver::server::handlers::HttpHandlerBase
    {
 public:
  static constexpr string_view kName = "handler-patient-by-id";

  PatientByIdHandler(const userver::components::ComponentConfig& config, const userver::components::ComponentContext& context)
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
}
