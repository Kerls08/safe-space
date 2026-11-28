package com.safe.space.repository;

import com.safe.space.model.CalmDownExercise;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CalmDownExerciseRepository extends JpaRepository<CalmDownExercise, Long> {

    List<CalmDownExercise> findByActiveTrueOrderByPriorityAscTitleAsc();

    List<CalmDownExercise> findAllByOrderByPriorityAscTitleAsc();

    Optional<CalmDownExercise> findByExerciseCode(String exerciseCode);

    boolean existsByExerciseCode(String exerciseCode);

    long countByActiveTrueAndCrisisSafeTrue();
}
