package com.safe.space.model;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * Dynamic Calm-Down Kit exercise curated by Counseling Staff
 * (Psychometrician, Psychologist, and Guidance Counselor).
 *
 * Ethical guardrails:
 *   - Only clinical staff can author or modify intervention templates.
 *   - Breathing phase durations are bounded to physiologically safe limits.
 *   - Crisis-safe flag restricts high-distress/crisis prescriptions to
 *     clinically appropriate stabilization techniques.
 */
@Entity
@Table(name = "calm_down_exercises", indexes = {
        @Index(name = "idx_cde_active", columnList = "active"),
        @Index(name = "idx_cde_modality", columnList = "modality"),
        @Index(name = "idx_cde_priority", columnList = "priority")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CalmDownExercise {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Stable slug/identifier (e.g., "box-breathing-444", "grounding-54321"). */
    @Column(name = "exercise_code", nullable = false, unique = true, length = 80)
    private String exerciseCode;

    /** Student-facing title. */
    @Column(nullable = false, length = 160)
    private String title;

    /** Concise, non-diagnostic card subtitle. */
    @Column(length = 300)
    private String subtitle;

    /** Trauma-informed explanation shown when recommended to a student. */
    @Column(length = 500)
    private String rationale;

    /**
     * Exercise modality:
     * BREATHING | GROUNDING | MUSCLE | JOURNAL | AFFIRMATION
     */
    @Column(nullable = false, length = 30)
    private String modality;

    /** Optional FontAwesome icon class (rendered without background fill). */
    @Column(length = 60)
    private String icon;

    /**
     * Comma-separated emotion tags targeted by this exercise
     * (e.g., "Anxious,Frustrated,Angry"). Blank/null applies to all emotions.
     */
    @Column(name = "emotion_tags", length = 300)
    private String emotionTags;

    /** Minimum energy score (1 to 10) for contextual matching. */
    @Column(name = "min_energy", nullable = false)
    @Builder.Default
    private int minEnergy = 1;

    /** Maximum energy score (1 to 10) for contextual matching. */
    @Column(name = "max_energy", nullable = false)
    @Builder.Default
    private int maxEnergy = 10;

    /** Approved by Counseling Staff for high-intensity (8–10) and crisis escalation. */
    @Column(name = "crisis_safe", nullable = false)
    @Builder.Default
    private boolean crisisSafe = false;

    /** Lower number = higher recommendation priority. */
    @Column(nullable = false)
    @Builder.Default
    private int priority = 50;

    // ── Breathing Parameters (for BREATHING modality) ──

    @Column(name = "inhale_seconds")
    @Builder.Default
    private Integer inhaleSeconds = 4;

    @Column(name = "hold_seconds")
    @Builder.Default
    private Integer holdSeconds = 4;

    @Column(name = "exhale_seconds")
    @Builder.Default
    private Integer exhaleSeconds = 4;

    @Column(name = "hold_after_exhale_seconds")
    @Builder.Default
    private Integer holdAfterExhaleSeconds = 4;

    @Column(name = "recommended_cycles")
    @Builder.Default
    private Integer recommendedCycles = 4;

    /** Allows students uncomfortable with breath-holding to skip hold phases. */
    @Column(name = "allow_skip_hold", nullable = false)
    @Builder.Default
    private boolean allowSkipHold = true;

    // ── Structured Steps / Prompts Payload ──

    /** JSON array of modality-specific steps, prompts, or affirmations. */
    @Column(name = "steps_json", columnDefinition = "TEXT")
    private String stepsJson;

    /** Supportive closing message shown upon completion. */
    @Column(name = "completion_message", length = 400)
    private String completionMessage;

    @Column(nullable = false)
    @Builder.Default
    private boolean active = true;

    @Column(name = "system_default", nullable = false)
    @Builder.Default
    private boolean systemDefault = false;

    @Column(name = "created_by", length = 80)
    private String createdBy;

    @Column(name = "updated_by", length = 80)
    private String updatedBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @PrePersist
    protected void onCreate() {
        LocalDateTime now = LocalDateTime.now();
        if (createdAt == null) {
            createdAt = now;
        }
        updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
