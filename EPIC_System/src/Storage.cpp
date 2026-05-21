#include "Storage.hpp"

#include <random>

namespace EPIC
{

using namespace std;

Storage& Storage::Instance()
{
  static Storage instance;
  return instance;
}

string Storage::CreateSession(const string& userId)
{
  lock_guard lock(mutex_);
  string token = GenerateToken();
  sessions_[token] = userId;
  return token;
}

optional<string> Storage::ValidateSession(const string& token) const
{
  lock_guard lock(mutex_);
  auto it = sessions_.find(token);
  if (it == sessions_.end())
  {
    return nullopt;
  }
  return it->second;
}

void Storage::DeleteSession(const string& token)
{
  lock_guard lock(mutex_);
  sessions_.erase(token);
}

string Storage::GenerateToken()
{
  static const char kHexChars[] = "0123456789abcdef";
  static mt19937 rng{random_device{}()};
  string token;
  token.reserve(32);
  for (int i = 0; i < 32; i++)
  {
    token += kHexChars[rng() % 16];
  }
  return token;
}

}
