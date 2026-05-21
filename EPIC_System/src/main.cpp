#include <userver/clients/dns/component.hpp>
#include <userver/clients/http/component.hpp>
#include <userver/components/minimal_server_component_list.hpp>
#include <userver/server/handlers/ping.hpp>
#include <userver/server/handlers/tests_control.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/redis/component.hpp>
#include <userver/storages/secdist/component.hpp>
#include <userver/storages/secdist/provider_component.hpp>
#include <userver/testsuite/testsuite_support.hpp>
#include <userver/utils/daemon_run.hpp>

#include "PatientService/PatientHandlers.hpp"
#include "RecordsService/RecordHandlers.hpp"
#include "UserService/AuthHandlers.hpp"
#include "UserService/UserHandlers.hpp"

int main(int argc, char* argv[])
{
  const auto component_list =
      userver::components::MinimalServerComponentList()
          .Append<userver::server::handlers::Ping>()
          .Append<userver::components::TestsuiteSupport>()
          .Append<userver::components::HttpClient>()
          .Append<userver::clients::dns::Component>()
          .Append<userver::server::handlers::TestsControl>()

          .Append<userver::components::Secdist>()
          .Append<userver::components::DefaultSecdistProvider>()

          .Append<userver::components::Postgres>("postgres-db")
          .Append<userver::components::Redis>("redis-db")

          .Append<EPIC::UserService::RegisterHandler>()
          .Append<EPIC::UserService::LoginHandler>()
          .Append<EPIC::UserService::LogoutHandler>()
          .Append<EPIC::UserService::UsersHandler>()
          .Append<EPIC::PatientService::PatientsHandler>()
          .Append<EPIC::PatientService::PatientByIdHandler>()
          .Append<EPIC::RecordsService::RecordsHandler>()
          .Append<EPIC::RecordsService::RecordByIdHandler>()
          .Append<EPIC::RecordsService::PatientRecordsHandler>();

  return userver::utils::DaemonMain(argc, argv, component_list);
}
