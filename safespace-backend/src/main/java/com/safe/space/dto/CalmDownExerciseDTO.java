package com.safe.space.dto;

import lombok.*;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * Structured representation of a dynamic Calm-Down Kit exercise,
 * used by both Counseling Staff management endpoints and Student delivery endpoints.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CalmDownExerciseDTO {

    private Long id;
    private String exerciseCode;
    private String title;
    private String subtitle;
    private String rationale;
    private String modality; // BREATHING | GROUNDING | MUSCLE | JOURNAL | AFFIRMATION
    private String icon;

    private String emotionTags;
    private int minEnergy;
    private int maxEnergy;
    private boolean crisisSafe;
    private int priority;

    private Integer inhaleSeconds;
    private Integer holdSeconds;
    private Integer exhaleSeconds;
    private Integer holdAfterExhaleSeconds;
    private Integer recommendedCycles;
    private boolean allowSkipHold;

    /** Parsed structured steps/prompts/items so clients never manipulate raw JSON. */
    private List<Map<String, Object>> steps;

    private String completionMessage;
    private boolean active;
    private boolean systemDefault;

    /** Populated for student requests if the student pinned this exercise. */
    private boolean pinned;

    private String createdBy;
    private String updatedBy;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
