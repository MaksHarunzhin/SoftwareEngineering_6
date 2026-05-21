#pragma once
#include <string>

namespace EPIC {

struct User {
  std::string id;
  std::string login;
  std::string firstName;
  std::string lastName;
  std::string role;
};

struct Patient {
  std::string id;
  std::string firstName;
  std::string lastName;
  std::string middleName;
  std::string birthDate;
  std::string policyNumber;
  std::string phone;
};

struct MedicalRecord {
  std::string id;
  std::string patientId;
  std::string doctorId;
  std::string date;
  std::string diagnosis;
  std::string treatment;
  std::string notes;
};

}  // namespace EPIC
