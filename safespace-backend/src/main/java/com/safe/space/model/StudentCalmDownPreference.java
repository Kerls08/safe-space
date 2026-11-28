package com.safe.space.model;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * Stores an individual student's personal Calm-Down Kit comfort settings
 * and pinned exercises.
 *
 * Ethical considerations:
 *   - Scoped strictly to the authenticated user.
 *   - Supports trauma-informed physiological comfort (e.g., skipping breath-hold
 *     phases or choosing a gentler pace within clinically safe limits).
 */
@Entity
@Table(name = "student_calm_down_preferences", indexes = {
        @Index(name = "idx_scdp_username", columnList = "username", unique = true)
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class StudentCalmDownPreference {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 100)
    private String username;

    /** Comma-separated exerciseCode values pinned to the student's personal kit. */
    @Column(name = "pinned_exercise_codes", length = 600)
    private String pinnedExerciseCodes;

    /** Breathing/timer comfort pace: GENTLE | STANDARD | SLOW */
    @Column(name = "preferred_pace", nullable = false, length = 20)
    @Builder.Default
    private String preferredPace = "STANDARD";

    /** Skips breath-hold phases across breathing exercises for comfort/asthma/panic safety. */
    @Column(name = "skip_breath_hold", nullable = false)
    @Builder.Default
    private boolean skipBreathHold = false;

    /** Preferred exercise modality when multiple interventions match: ANY | BREATHING | GROUNDING | MUSCLE | JOURNAL | AFFIRMATION */
    @Column(name = "preferred_modality", nullable = false, length = 30)
    @Builder.Default
    private String preferredModality = "ANY";

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    @PreUpdate
    protected void onSave() {
        updatedAt = LocalDateTime.now();
    }
}
