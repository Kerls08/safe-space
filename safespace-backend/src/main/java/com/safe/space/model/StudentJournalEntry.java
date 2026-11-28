package com.safe.space.model;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * Private reflective journal entry created by a student inside the Calm-Down Kit.
 *
 * Ethical privacy boundary:
 *   - Strictly private to the student who wrote it (never exposed to Peer Mirror
 *     or Counseling Staff endpoints).
 *   - Students retain full data sovereignty to view and permanently delete
 *     their saved reflections at any time.
 */
@Entity
@Table(name = "student_journal_entries", indexes = {
        @Index(name = "idx_sje_username_created", columnList = "username, created_at")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class StudentJournalEntry {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 100)
    private String username;

    @Column(name = "exercise_code", length = 80)
    private String exerciseCode;

    @Column(name = "exercise_title", length = 160)
    private String exerciseTitle;

    /** JSON array of { "prompt": "...", "response": "..." } items. */
    @Column(name = "entries_json", nullable = false, columnDefinition = "TEXT")
    private String entriesJson;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
    }
}
