package com.safe.space.repository;

import com.safe.space.model.StudentJournalEntry;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface StudentJournalEntryRepository extends JpaRepository<StudentJournalEntry, Long> {

    List<StudentJournalEntry> findTop30ByUsernameOrderByCreatedAtDesc(String username);

    Optional<StudentJournalEntry> findByIdAndUsername(Long id, String username);
}
