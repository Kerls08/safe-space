package com.safe.space.model;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * Represents an anonymous chat session between a student and a professional.
 *
 * The student is identified only by a pseudonym — their real identity
 * is never stored or exposed. The professional is identified by their
 * role-based name/ID for accountability.
 *
 * Lifecycle: WAITING → ACTIVE → CLOSED
 */
@Entity
@Table(name = "chat_sessions")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ChatSession {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Unique public session identifier. */
    @Column(nullable = false, unique = true)
    private String sessionId;

    /** Student's anonymous pseudonym (never their real name). */
    @Column(nullable = false, length = 100)
    private String studentPseudonym;

    /**
     * Authenticated username of the student who owns this session.
     * Used for session discovery (so the student can find sessions
     * initiated on their behalf by professionals from crisis alerts).
     * NEVER exposed in chat messages — only used for lookup.
     */
    @Column(length = 50)
    private String studentUserId;

    /** ID of the assigned professional (null while waiting). */
    @Column(length = 100)
    private String professionalId;

    /** Display name of the assigned professional. */
    @Column(length = 100)
    private String professionalName;

    /**
     * Session status:
     * WAITING — student initiated, waiting for a professional
     * ACTIVE — professional accepted, conversation in progress
     * CLOSED — session ended by either party
     */
    @Column(nullable = false, length = 20)
    private String status;

    /** Optional topic/concern the student described when starting the session. */
    @Column(length = 500)
    private String topic;

    /** The emotion tag the student was feeling (from their last post, if any). */
    @Column(length = 20)
    private String emotionTag;

    /** Energy score at the time of initiating chat (if available). */
    @Column
    private Integer energyScore;

    /** Whether crisis keywords were detected in the topic/initial message. */
    @Column(nullable = false)
    private boolean crisisFlag;

    /** Total message count in this session. */
    @Column(nullable = false)
    private int messageCount;

    /** Who closed the session: "student", "professional", or "system". */
    @Column(length = 30)
    private String closedBy;

    /** Optional boundary reason selected by student when declining outreach. */
    @Column(length = 200)
    private String declineReason;

    /** Recommended Calm-Down Kit exercise code for asynchronous care packages. */
    @Column(length = 80)
    private String carePackageExerciseCode;

    /** Recommended Calm-Down Kit exercise title for asynchronous care packages. */
    @Column(length = 150)
    private String carePackageExerciseTitle;

    /** One-way counselor reassurance note requiring zero synchronous reply. */
    @Column(length = 1500)
    private String carePackageNote;

    /** Optional campus walk-in schedule or offline consultation instructions. */
    @Column(length = 600)
    private String carePackageWalkInInfo;

    @Column
    private LocalDateTime carePackageSentAt;

    @Column(length = 100)
    private String carePackageSentBy;

    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column
    private LocalDateTime acceptedAt;

    @Column
    private LocalDateTime closedAt;

    /** Whether student deleted/hid this session from their view. */
    @Column(nullable = false, columnDefinition = "boolean default false")
    @Builder.Default
    private boolean deletedByStudent = false;

    /** Whether professional deleted/hid this session from their view. */
    @Column(nullable = false, columnDefinition = "boolean default false")
    @Builder.Default
    private boolean deletedByProfessional = false;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null)
            createdAt = LocalDateTime.now();
        if (status == null)
            status = "WAITING";
    }
}
