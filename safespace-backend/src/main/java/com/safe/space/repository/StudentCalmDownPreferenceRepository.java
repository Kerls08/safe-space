package com.safe.space.repository;

import com.safe.space.model.StudentCalmDownPreference;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface StudentCalmDownPreferenceRepository extends JpaRepository<StudentCalmDownPreference, Long> {

    Optional<StudentCalmDownPreference> findByUsername(String username);
}
