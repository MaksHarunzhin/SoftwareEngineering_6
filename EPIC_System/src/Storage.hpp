#pragma once
#include <mutex>
#include <optional>
#include <string>
#include <unordered_map>

namespace EPIC
{
class Storage
{
 public:
  static Storage& Instance();

  std::string CreateSession(const std::string& userId);
  std::optional<std::string> ValidateSession(const std::string& token) const;
  void DeleteSession(const std::string& token);

 private:
  Storage() {}
  static std::string GenerateToken();

  mutable std::mutex mutex_;
  std::unordered_map<std::string, std::string> sessions_;
};
}
