#include <userver/utest/utest.hpp>
#include "../Storage.hpp"

using namespace std;

UTEST(UserSession, CreateSessionReturnsToken)
{
  auto& storage = EPIC::Storage::Instance();
  string token = storage.CreateSession("42");
  EXPECT_FALSE(token.empty());
}

UTEST(UserSession, ValidateSessionSuccess)
{
  auto& storage = EPIC::Storage::Instance();
  string token = storage.CreateSession("42");
  auto result = storage.ValidateSession(token);
  ASSERT_TRUE(result.has_value());
  EXPECT_EQ(*result, "42");
}

UTEST(UserSession, ValidateSessionInvalidToken)
{
  auto& storage = EPIC::Storage::Instance();
  auto result = storage.ValidateSession("invalid_token_xyz");
  EXPECT_FALSE(result.has_value());
}

UTEST(UserSession, DeleteSessionInvalidatesToken)
{
  auto& storage = EPIC::Storage::Instance();
  string token = storage.CreateSession("42");
  ASSERT_TRUE(storage.ValidateSession(token).has_value());
  storage.DeleteSession(token);
  EXPECT_FALSE(storage.ValidateSession(token).has_value());
}

UTEST(UserSession, TwoSessionsAreIndependent)
{
  auto& storage = EPIC::Storage::Instance();
  string token1 = storage.CreateSession("42");
  string token2 = storage.CreateSession("42");
  EXPECT_NE(token1, token2);
  storage.DeleteSession(token1);
  EXPECT_FALSE(storage.ValidateSession(token1).has_value());
  EXPECT_TRUE(storage.ValidateSession(token2).has_value());
}
