package com.safe.space.service;

import com.safe.space.dto.*;
import com.safe.space.model.ChatMessage;
import com.safe.space.model.ChatSession;
import com.safe.space.repository.ChatMessageRepository;
import com.safe.space.repository.ChatSessionRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Anonymized Communication service.
 *
 * Manages the lifecycle of anonymous chat sessions between
 * students (identified by pseudonym only) and professionals.
 *
 * Session lifecycle:
 * 1. Student initiates → status=WAITING, enters professional queue
 * 2. Professional accepts → status=ACTIVE, conversation begins
 * 3. Either party closes → status=CLOSED
 *
 * Crisis-flagged sessions are prioritized in the professional queue.
 */
@Service
@Slf4j
public class AnonymousChatService {

    private final ChatSessionRepository sessionRepository;
    private final ChatMessageRepository messageRepository;
    private final CrisisKeywordService crisisKeywordService;
    private final FallbackResponseService fallbackResponseService;
    private final ObjectProvider<CrisisAlertService> crisisAlertServiceProvider;

    public AnonymousChatService(
            ChatSessionRepository sessionRepository,
            ChatMessageRepository messageRepository,
            CrisisKeywordService crisisKeywordService,
            FallbackResponseService fallbackResponseService,
            ObjectProvider<CrisisAlertService> crisisAlertServiceProvider) {
        this.sessionRepository = sessionRepository;
        this.messageRepository = messageRepository;
        this.crisisKeywordService = crisisKeywordService;
        this.fallbackResponseService = fallbackResponseService;
        this.crisisAlertServiceProvider = crisisAlertServiceProvider;
    }

    private static final List<String> PSEUDONYM_SEEDS = List.of(
            "Willow", "Nova", "Echo", "Sol", "River",
            "Sky", "Leaf", "Sage", "Mira", "Kai",
            "Luna", "Fern", "Blaze", "Cedar", "Dew");

    // ── Session Management ──

    /**
     * Student initiates a new anonymous chat session.
     * Auto-generates a pseudonym if not provided, scans topic for crisis keywords.
     */
    @Transactional
    public ChatSessionResponse createSession(ChatSessionRequest request) {
        // If student is logged in, check if they already have an open session (WAITING,
        // INVITED, or ACTIVE)
        if (request.getStudentUserId() != null && !request.getStudentUserId().isBlank()) {
            List<ChatSession> open = sessionRepository.findOpenSessionsForStudent(request.getStudentUserId(),
                    request.getPseudonym());
            if (!open.isEmpty()) {
                boolean allWaitingOrInvited = open.stream()
                        .allMatch(s -> "WAITING".equals(s.getStatus()) || "INVITED".equals(s.getStatus()));
                if (request.isForceNew() || allWaitingOrInvited) {
                    for (ChatSession oldSession : open) {
                        oldSession.setStatus("CLOSED");
                        oldSession.setClosedBy("student");
                        oldSession.setClosedAt(LocalDateTime.now());
                        sessionRepository.save(oldSession);
                        log.info("Closed previous open session {} ({}) for student '{}' to create new session.",
                                oldSession.getSessionId(), oldSession.getStatus(), request.getStudentUserId());
                    }
                } else {
                    ChatSession existing = open.get(0);
                    log.info("Student '{}' already has an active chat session: {} (status: {}). Returning existing.",
                            request.getStudentUserId(), existing.getSessionId(), existing.getStatus());
                    long unread = messageRepository
                            .countBySessionIdAndSenderTypeNotAndReadFalse(existing.getSessionId(), "student");
                    return toSessionResponse(existing, unread);
                }
            }
        }

        String pseudonym = (request.getPseudonym() != null && !request.getPseudonym().isBlank())
                ? request.getPseudonym().trim()
                : generatePseudonym();

        // Scan topic for crisis keywords
        boolean crisisFlag = false;
        if (request.getTopic() != null && !request.getTopic().isBlank()) {
            crisisFlag = crisisKeywordService.isCrisis(request.getTopic());
        }

        String sessionId = "chat-" + Long.toString(System.currentTimeMillis(), 36)
                + "-" + UUID.randomUUID().toString().substring(0, 8);

        ChatSession session = ChatSession.builder()
                .sessionId(sessionId)
                .studentPseudonym(pseudonym)
                .studentUserId(request.getStudentUserId())
                .status("WAITING")
                .topic(request.getTopic())
                .emotionTag(request.getEmotionTag())
                .energyScore(request.getEnergyScore())
                .crisisFlag(crisisFlag)
                .messageCount(0)
                .build();

        sessionRepository.save(session);

        if (crisisFlag) {
            triggerCrisisChatAlert(
                    sessionId,
                    pseudonym,
                    request.getTopic(),
                    request.getEmotionTag(),
                    request.getEnergyScore());
        }

        log.info("Chat session created: sessionId={}, pseudonym={}, crisis={}, topic={}",
                sessionId, pseudonym, crisisFlag,
                request.getTopic() != null ? request.getTopic().substring(0, Math.min(50, request.getTopic().length()))
                        : "none");

        return toSessionResponse(session, 0);
    }

    /**
     * Professional creates a gentle crisis outreach invitation for a student.
     * Status is set to INVITED, waiting for the student's consent.
     */
    @Transactional
    public ChatSessionResponse createOutreachInvite(String studentUserId, String pseudonym, String topic,
            String emotionTag, Integer energyScore,
            String professionalId, String professionalName) {
        String sessionId = "chat-" + Long.toString(System.currentTimeMillis(), 36)
                + "-" + UUID.randomUUID().toString().substring(0, 8);

        ChatSession session = ChatSession.builder()
                .sessionId(sessionId)
                .studentPseudonym(pseudonym)
                .studentUserId(studentUserId)
                .professionalId(professionalId)
                .professionalName(professionalName)
                .status("INVITED")
                .topic(topic)
                .emotionTag(emotionTag)
                .energyScore(energyScore)
                .crisisFlag(true)
                .messageCount(1)
                .build();

        sessionRepository.save(session);

        String greetingContent = "Hello. I'm " + professionalName
                + " from Guidance. I came across your post and wanted to make sure you're doing okay. We opened a private, confidential space if you'd like to talk. There is zero pressure to reply if you just wanted to vent, but if you need a listening ear, I'm here.";
        String messageId = "msg-" + Long.toString(System.currentTimeMillis(), 36)
                + "-" + UUID.randomUUID().toString().substring(0, 6);

        ChatMessage greetingMessage = ChatMessage.builder()
                .messageId(messageId)
                .sessionId(sessionId)
                .senderType("professional")
                .senderName(professionalName)
                .content(greetingContent)
                .read(false)
                .build();

        messageRepository.save(greetingMessage);

        log.info("Crisis outreach invite created: sessionId={}, studentUserId={}, professional={}",
                sessionId, studentUserId, professionalName);

        return toSessionResponse(session, 0);
    }

    /**
     * Student accepts an outreach invitation.
     * Transitions status from INVITED to ACTIVE.
     */
    @Transactional
    public ChatSessionResponse acceptInvite(String sessionId, String studentUserId) {
        ChatSession session = findSession(sessionId);

        if (!"INVITED".equals(session.getStatus())) {
            throw new IllegalStateException("Session is not in INVITED status. Current: " + session.getStatus());
        }

        session.setStatus("ACTIVE");
        session.setAcceptedAt(LocalDateTime.now());
        session.setMessageCount(session.getMessageCount() + 1);
        sessionRepository.save(session);

        String msgId = "msg-" + Long.toString(System.currentTimeMillis(), 36)
                + "-" + UUID.randomUUID().toString().substring(0, 6);
        ChatMessage sysMsg = ChatMessage.builder()
                .messageId(msgId)
                .sessionId(sessionId)
                .senderType("system")
                .senderName("System")
                .content("Student accepted the invitation and joined the chat.")
                .read(false)
                .delivered(true)
                .build();
        messageRepository.save(sysMsg);

        log.info("Outreach invite accepted: sessionId={}, student={}", sessionId, studentUserId);

        try {
            CrisisAlertService alertSvc = crisisAlertServiceProvider.getIfAvailable();
            if (alertSvc != null) {
                alertSvc.updateAlertOutreachStatus(sessionId, "ACTIVE",
                        "Student accepted outreach check-in. In active counseling.");
            }
        } catch (Exception e) {
            log.warn("Could not update linked alert on accept: {}", e.getMessage());
        }

        return toSessionResponse(session, 0);
    }

    /**
     * Student declines an outreach invitation.
     * Transitions status from INVITED to DECLINED.
     */
    @Transactional
    public ChatSessionResponse declineInvite(String sessionId, String studentUserId) {
        return declineInvite(sessionId, studentUserId, null);
    }

    @Transactional
    public ChatSessionResponse declineInvite(String sessionId, String studentUserId, String declineReason) {
        ChatSession session = findSession(sessionId);

        if (!"INVITED".equals(session.getStatus())) {
            throw new IllegalStateException("Session is not in INVITED status. Current: " + session.getStatus());
        }

        String normalizedReason = (declineReason != null && !declineReason.isBlank())
                ? declineReason.trim()
                : "Prefers to vent only";
        if (normalizedReason.length() > 180) {
            normalizedReason = normalizedReason.substring(0, 180);
        }

        session.setStatus("DECLINED");
        session.setClosedBy("student_declined");
        session.setClosedAt(LocalDateTime.now());
        session.setDeclineReason(normalizedReason);
        session.setMessageCount(session.getMessageCount() + 1);
        sessionRepository.save(session);

        String msgId = "msg-" + Long.toString(System.currentTimeMillis(), 36)
                + "-" + UUID.randomUUID().toString().substring(0, 6);
        ChatMessage sysMsg = ChatMessage.builder()
                .messageId(msgId)
                .sessionId(sessionId)
                .senderType("system")
                .senderName("System")
                .content("Student declined live consultation (" + normalizedReason + ").")
                .read(true)
                .delivered(true)
                .build();
        messageRepository.save(sysMsg);

        log.info("Outreach invite declined: sessionId={}, student={}, reason={}", sessionId, studentUserId,
                normalizedReason);

        try {
            CrisisAlertService alertSvc = crisisAlertServiceProvider.getIfAvailable();
            if (alertSvc != null) {
                alertSvc.updateAlertOutreachStatus(sessionId, "DECLINED",
                        "Student declined counseling outreach (" + normalizedReason + ").");
            }
        } catch (Exception e) {
            log.warn("Could not update linked alert on decline: {}", e.getMessage());
        }

        return toSessionResponse(session, 0);
    }

    /**
     * Dispatch a one-way Asynchronous Care Package to a student who declined live
     * chat.
     * Does not open an active two-way session and places zero pressure on the
     * student to reply.
     */
    @Transactional
    public ChatSessionResponse dispatchCarePackageSession(
            String studentUserId,
            String pseudonym,
            String emotionTag,
            Integer energyScore,
            String professionalId,
            String professionalName,
            String careNote,
            String exerciseCode,
            String exerciseTitle,
            String walkInInfo) {

        LocalDateTime now = LocalDateTime.now();
        String safeNote = (careNote != null && !careNote.isBlank())
                ? careNote.trim()
                : "Thank you for sharing on Safe Space. There is no pressure to reply or join a live chat. Whenever you want quiet support, self-guided exercises and campus walk-in counseling remain open to you.";
        if (safeNote.length() > 1400) {
            safeNote = safeNote.substring(0, 1400);
        }

        String safeCode = (exerciseCode != null && !exerciseCode.isBlank()) ? exerciseCode.trim() : "grounding-54321";
        String safeTitle = (exerciseTitle != null && !exerciseTitle.isBlank()) ? exerciseTitle.trim()
                : "5-4-3-2-1 Sensory Grounding";
        String safeWalkIn = (walkInInfo != null && !walkInInfo.isBlank()) ? walkInInfo.trim() : null;
        if (safeWalkIn != null && safeWalkIn.length() > 550) {
            safeWalkIn = safeWalkIn.substring(0, 550);
        }

        String sessionId = "care-" + Long.toString(System.currentTimeMillis(), 36)
                + "-" + UUID.randomUUID().toString().substring(0, 8);

        ChatSession careSession = ChatSession.builder()
                .sessionId(sessionId)
                .studentPseudonym(pseudonym)
                .studentUserId(studentUserId)
                .professionalId(professionalId)
                .professionalName(professionalName)
                .status("CARE_PACKAGE")
                .topic("Self-Guided Care Note from " + professionalName)
                .emotionTag(emotionTag)
                .energyScore(energyScore)
                .crisisFlag(false)
                .messageCount(1)
                .closedBy("async_care_package")
                .closedAt(now)
                .carePackageExerciseCode(safeCode)
                .carePackageExerciseTitle(safeTitle)
                .carePackageNote(safeNote)
                .carePackageWalkInInfo(safeWalkIn)
                .carePackageSentAt(now)
                .carePackageSentBy(professionalName)
                .build();

        sessionRepository.save(careSession);

        StringBuilder msgBuilder = new StringBuilder();
        msgBuilder.append(safeNote);
        msgBuilder.append("\n\nSuggested Self-Guided Tool: ").append(safeTitle);
        if (safeWalkIn != null && !safeWalkIn.isBlank()) {
            msgBuilder.append("\nOffline / Walk-In Option: ").append(safeWalkIn);
        }

        String msgId = "msg-" + Long.toString(System.currentTimeMillis(), 36)
                + "-" + UUID.randomUUID().toString().substring(0, 6);
        ChatMessage careMsg = ChatMessage.builder()
                .messageId(msgId)
                .sessionId(sessionId)
                .senderType("professional")
                .senderName(professionalName)
                .content(msgBuilder.toString())
                .read(false)
                .delivered(true)
                .build();
        messageRepository.save(careMsg);

        log.info("Asynchronous care package dispatched: sessionId={}, pseudonym={}, professional={}, exercise={}",
                sessionId, pseudonym, professionalName, safeCode);

        return toSessionResponse(careSession, 1);
    }

    /**
     * Professional accepts a waiting session.
     * Transitions status from WAITING to ACTIVE.
     */
    @Transactional
    public ChatSessionResponse acceptSession(String sessionId, String professionalId, String professionalName) {
        ChatSession session = findSession(sessionId);

        if (!"WAITING".equals(session.getStatus())) {
            throw new IllegalStateException("Session is not in WAITING status. Current: " + session.getStatus());
        }

        session.setStatus("ACTIVE");
        session.setProfessionalId(professionalId);
        session.setProfessionalName(professionalName);
        session.setAcceptedAt(LocalDateTime.now());
        session.setMessageCount(session.getMessageCount() + 1);
        sessionRepository.save(session);

        // Mark any waiting intake messages as delivered
        List<ChatMessage> existing = messageRepository.findBySessionIdOrderBySentAtAsc(sessionId);
        for (ChatMessage m : existing) {
            if (!m.isDelivered()) {
                m.setDelivered(true);
                messageRepository.save(m);
            }
        }

        String msgId = "msg-" + Long.toString(System.currentTimeMillis(), 36)
                + "-" + UUID.randomUUID().toString().substring(0, 6);
        ChatMessage sysMsg = ChatMessage.builder()
                .messageId(msgId)
                .sessionId(sessionId)
                .senderType("system")
                .senderName("System")
                .content(professionalName
                        + " has joined the conversation. This space is active, private, and confidential.")
                .read(false)
                .delivered(true)
                .build();
        messageRepository.save(sysMsg);

        log.info("Chat session accepted: sessionId={}, professional={}", sessionId, professionalName);

        try {
            CrisisAlertService alertSvc = crisisAlertServiceProvider.getIfAvailable();
            if (alertSvc != null) {
                alertSvc.updateAlertOutreachStatus(sessionId, "ACTIVE", null);
            }
        } catch (Exception e) {
            log.warn("Could not update linked alert on accept: {}", e.getMessage());
        }

        return toSessionResponse(session, 0);
    }

    /**
     * Close a chat session.
     */
    @Transactional
    public ChatSessionResponse closeSession(String sessionId, String closedBy) {
        ChatSession session = findSession(sessionId);

        if ("CLOSED".equals(session.getStatus())) {
            throw new IllegalStateException("Session is already closed.");
        }

        session.setStatus("CLOSED");
        session.setClosedBy(closedBy);
        session.setClosedAt(LocalDateTime.now());
        sessionRepository.save(session);

        log.info("Chat session closed: sessionId={}, closedBy={}", sessionId, closedBy);

        try {
            CrisisAlertService alertSvc = crisisAlertServiceProvider.getIfAvailable();
            if (alertSvc != null) {
                alertSvc.updateAlertOutreachStatus(sessionId, "CONCLUDED", "Session closed by " + closedBy + ".");
            }
        } catch (Exception e) {
            log.warn("Could not update linked alert on close: {}", e.getMessage());
        }

        return toSessionResponse(session, 0);
    }

    /**
     * Delete a chat session and all its messages.
     * Allowed for student owner, assigned professional, or admin.
     */
    @Transactional
    public void deleteSession(String sessionId, String requesterId, String role) {
        deleteSession(sessionId, requesterId, null, role, null);
    }

    @Transactional
    public void deleteSession(String sessionId, String requesterId, String institutionalId, String role) {
        deleteSession(sessionId, requesterId, institutionalId, role, null);
    }

    /**
     * Delete a chat session and all its messages.
     * Allowed for student owner/participant, assigned professional, or staff/admin.
     */
    @Transactional
    public void deleteSession(String sessionId, String requesterId, String institutionalId, String role,
            String pseudonym) {
        ChatSession session = findSession(sessionId);

        boolean isStudentOwner = false;
        if ("STUDENT".equalsIgnoreCase(role)) {
            // 1. Matched by username or institutional ID
            if ((requesterId != null && requesterId.equalsIgnoreCase(session.getStudentUserId()))
                    || (institutionalId != null && institutionalId.equalsIgnoreCase(session.getStudentUserId()))) {
                isStudentOwner = true;
            }
            // 2. Matched by student pseudonym passed from client session
            else if (pseudonym != null && (pseudonym.equalsIgnoreCase(session.getStudentPseudonym())
                    || pseudonym.equalsIgnoreCase(session.getStudentUserId()))) {
                isStudentOwner = true;
            }
            // 3. Matched if requesterId equals studentPseudonym
            else if (requesterId != null && requesterId.equalsIgnoreCase(session.getStudentPseudonym())) {
                isStudentOwner = true;
            }
            // 4. Session has no studentUserId set (anonymous room initiated without
            // account)
            else if (session.getStudentUserId() == null || session.getStudentUserId().isBlank()) {
                isStudentOwner = true;
            }
            // 5. If the session is an outreach check-in invitation (INVITED/DECLINED) or
            // WAITING/CLOSED,
            // any authenticated student in possession of this session is authorized to
            // dismiss/delete it
            else if ("INVITED".equalsIgnoreCase(session.getStatus())
                    || "DECLINED".equalsIgnoreCase(session.getStatus())
                    || "WAITING".equalsIgnoreCase(session.getStatus())
                    || "CLOSED".equalsIgnoreCase(session.getStatus())) {
                isStudentOwner = true;
            }
        }

        boolean isProfessionalAssigned = (requesterId != null
                && requesterId.equalsIgnoreCase(session.getProfessionalId()));
        boolean isStaffOrAdmin = "PROFESSIONAL".equalsIgnoreCase(role)
                || "SUPER_ADMIN".equalsIgnoreCase(role)
                || "ADMIN".equalsIgnoreCase(role)
                || "MAINTENANCE".equalsIgnoreCase(role);

        if (!isStudentOwner && !isProfessionalAssigned && !isStaffOrAdmin) {
            throw new SecurityException("You do not have permission to delete this conversation.");
        }

        boolean isStudentRole = "STUDENT".equalsIgnoreCase(role);
        boolean isProfessionalRole = "PROFESSIONAL".equalsIgnoreCase(role) || "SUPER_ADMIN".equalsIgnoreCase(role);
        boolean isAdminRole = "ADMIN".equalsIgnoreCase(role) || "MAINTENANCE".equalsIgnoreCase(role);

        // 1. If student is deleting:
        if (isStudentRole || (isStudentOwner && !isProfessionalRole && !isAdminRole)) {
            session.setDeletedByStudent(true);

            // If outreach check-in was pending or declined, inform CrisisAlertService
            if ("INVITED".equalsIgnoreCase(session.getStatus())) {
                session.setStatus("DECLINED");
                session.setClosedBy("student_declined");
                session.setClosedAt(LocalDateTime.now());
                session.setDeclineReason("Dismissed check-in invitation");
                try {
                    CrisisAlertService alertSvc = crisisAlertServiceProvider.getIfAvailable();
                    if (alertSvc != null) {
                        alertSvc.updateAlertOutreachStatus(sessionId, "DECLINED",
                                "Student dismissed the check-in invitation (prefers to vent only).");
                    }
                } catch (Exception e) {
                    log.warn("Could not update linked alert on session deletion: {}", e.getMessage());
                }
            } else if ("DECLINED".equalsIgnoreCase(session.getStatus())) {
                try {
                    CrisisAlertService alertSvc = crisisAlertServiceProvider.getIfAvailable();
                    if (alertSvc != null) {
                        alertSvc.updateAlertOutreachStatus(sessionId, "DECLINED", null);
                    }
                } catch (Exception e) {
                    log.warn("Could not sync declined alert on session deletion: {}", e.getMessage());
                }
            } else if ("ACTIVE".equalsIgnoreCase(session.getStatus())) {
                // When an active session is deleted by the student, the session is formally
                // terminated
                session.setStatus("CLOSED");
                session.setClosedBy("student_deleted");
                session.setClosedAt(LocalDateTime.now());
                try {
                    CrisisAlertService alertSvc = crisisAlertServiceProvider.getIfAvailable();
                    if (alertSvc != null) {
                        alertSvc.updateAlertOutreachStatus(sessionId, "CONCLUDED",
                                "Student closed/deleted active counseling conversation.");
                    }
                } catch (Exception e) {
                    log.warn("Could not update linked alert on active session deletion: {}", e.getMessage());
                }
            }

            // If it was a student-only waiting session (never assigned to a counselor),
            // or if the professional also deleted it, permanently remove from DB.
            if ((session.getProfessionalId() == null && "WAITING".equalsIgnoreCase(session.getStatus()))
                    || session.isDeletedByProfessional()) {
                messageRepository.deleteBySessionId(sessionId);
                sessionRepository.delete(session);
                log.info(
                        "Chat session permanently deleted (both parties deleted or unassigned waiting): sessionId={}, deletedBy={}",
                        sessionId, requesterId);
            } else {
                sessionRepository.save(session);
                log.info("Chat session hidden for student (soft-deleted): sessionId={}, deletedBy={}", sessionId,
                        requesterId);
            }
            return;
        }

        // 2. If professional is deleting:
        if (isProfessionalRole || (isProfessionalAssigned && !isStudentRole && !isAdminRole)) {
            session.setDeletedByProfessional(true);

            // If the student has also deleted it, permanently delete from DB.
            if (session.isDeletedByStudent()) {
                messageRepository.deleteBySessionId(sessionId);
                sessionRepository.delete(session);
                log.info("Chat session permanently deleted (both parties deleted): sessionId={}, deletedBy={}",
                        sessionId, requesterId);
            } else {
                sessionRepository.save(session);
                log.info("Chat session hidden for professional (soft-deleted): sessionId={}, deletedBy={}", sessionId,
                        requesterId);
            }
            return;
        }

        // 3. Admin / Maintenance hard-delete:
        if (isAdminRole) {
            messageRepository.deleteBySessionId(sessionId);
            sessionRepository.delete(session);
            log.info("Chat session administratively deleted: sessionId={}, deletedBy={}", sessionId, requesterId);
        }
    }

    /**
     * Get a single session by ID.
     */
    @Transactional(readOnly = true)
    public ChatSessionResponse getSession(String sessionId) {
        ChatSession session = findSession(sessionId);
        long unread = messageRepository.countBySessionIdAndSenderTypeNotAndReadFalse(sessionId, "professional");
        return toSessionResponse(session, unread);
    }

    /**
     * Get all sessions for a student pseudonym.
     * Includes unread count (messages from professional/system that student hasn't
     * read).
     */
    @Transactional(readOnly = true)
    public List<ChatSessionResponse> getStudentSessions(String pseudonym) {
        return sessionRepository.findByStudentPseudonymAndDeletedByStudentFalseOrderByCreatedAtDesc(pseudonym).stream()
                .map(s -> {
                    long unread = 0;
                    if ("ACTIVE".equals(s.getStatus()) || "WAITING".equals(s.getStatus())
                            || "CARE_PACKAGE".equals(s.getStatus())) {
                        unread = messageRepository.countBySessionIdAndSenderTypeNotAndReadFalse(
                                s.getSessionId(), "student");
                    }
                    return toSessionResponse(s, unread);
                })
                .collect(Collectors.toList());
    }

    /**
     * Get all sessions linked to a student's user account.
     * This discovers sessions created on behalf of the student (e.g., from crisis
     * alerts)
     * that the student wouldn't find via pseudonym lookup alone.
     */
    @Transactional(readOnly = true)
    public List<ChatSessionResponse> getStudentSessionsByUserId(String userId) {
        return sessionRepository.findByStudentUserIdAndDeletedByStudentFalseOrderByCreatedAtDesc(userId).stream()
                .map(s -> {
                    long unread = 0;
                    if ("ACTIVE".equals(s.getStatus()) || "WAITING".equals(s.getStatus())
                            || "CARE_PACKAGE".equals(s.getStatus())) {
                        unread = messageRepository.countBySessionIdAndSenderTypeNotAndReadFalse(
                                s.getSessionId(), "student");
                    }
                    return toSessionResponse(s, unread);
                })
                .collect(Collectors.toList());
    }

    /**
     * Get the professional's session queue.
     * Returns WAITING sessions (prioritized: crisis first, then by time)
     * and ACTIVE sessions for the given professional.
     */
    @Transactional(readOnly = true)
    public Map<String, List<ChatSessionResponse>> getProfessionalQueue(String professionalId) {
        // Waiting queue: crisis first, then chronological
        List<ChatSession> crisisWaiting = sessionRepository
                .findByStatusAndCrisisFlagTrueAndDeletedByProfessionalFalseOrderByCreatedAtAsc("WAITING");
        List<ChatSession> allWaiting = sessionRepository
                .findByStatusAndDeletedByProfessionalFalseOrderByCreatedAtAsc("WAITING");

        // Deduplicate: crisis first, then non-crisis
        Set<String> crisisIds = crisisWaiting.stream().map(s -> s.getSessionId()).collect(Collectors.toSet());
        List<ChatSession> nonCrisisWaiting = allWaiting.stream()
                .filter(s -> !crisisIds.contains(s.getSessionId()))
                .collect(Collectors.toList());

        List<ChatSessionResponse> waitingQueue = new ArrayList<>();
        crisisWaiting.forEach(s -> waitingQueue.add(toSessionResponse(s, 0)));
        nonCrisisWaiting.forEach(s -> waitingQueue.add(toSessionResponse(s, 0)));

        boolean isSuperUser = professionalId != null
                && ("superadmin".equalsIgnoreCase(professionalId) || "admin".equalsIgnoreCase(professionalId));
        List<ChatSession> rawActive = (isSuperUser
                ? sessionRepository.findByStatusAndDeletedByProfessionalFalseOrderByCreatedAtDesc("ACTIVE")
                : sessionRepository.findByProfessionalIdAndStatusAndDeletedByProfessionalFalseOrderByCreatedAtDesc(
                        professionalId, "ACTIVE"))
                .stream()
                .filter(s -> {
                    if (s.isDeletedByStudent()) {
                        s.setStatus("CLOSED");
                        s.setClosedBy("student_deleted");
                        s.setClosedAt(LocalDateTime.now());
                        sessionRepository.save(s);
                        try {
                            CrisisAlertService alertSvc = crisisAlertServiceProvider.getIfAvailable();
                            if (alertSvc != null) {
                                alertSvc.updateAlertOutreachStatus(s.getSessionId(), "CONCLUDED",
                                        "Student closed/deleted active counseling conversation.");
                            }
                        } catch (Exception ignored) {
                        }
                        return false;
                    }
                    return true;
                })
                .collect(Collectors.toList());

        // Active sessions for this professional
        List<ChatSessionResponse> activeSessions = rawActive.stream()
                .map(s -> {
                    long unread = messageRepository.countBySessionIdAndSenderTypeNotAndReadFalse(
                            s.getSessionId(), "professional");
                    return toSessionResponse(s, unread);
                })
                .collect(Collectors.toList());

        List<ChatSession> rawInvited = isSuperUser
                ? sessionRepository.findByStatusAndDeletedByProfessionalFalseOrderByCreatedAtDesc("INVITED")
                : sessionRepository.findByProfessionalIdAndStatusAndDeletedByProfessionalFalseOrderByCreatedAtDesc(
                        professionalId, "INVITED");

        // Invited sessions sent by this professional (pending student response)
        List<ChatSessionResponse> invitedSessions = rawInvited.stream()
                .map(s -> toSessionResponse(s, 0))
                .collect(Collectors.toList());

        List<ChatSession> rawDeclined = isSuperUser
                ? sessionRepository.findByStatusAndDeletedByProfessionalFalseOrderByCreatedAtDesc("DECLINED")
                : sessionRepository.findByProfessionalIdAndStatusAndDeletedByProfessionalFalseOrderByCreatedAtDesc(
                        professionalId, "DECLINED");

        // Declined sessions for this professional so triage screens accurately reflect
        // status
        List<ChatSessionResponse> declinedSessions = rawDeclined.stream()
                .map(s -> toSessionResponse(s, 0))
                .collect(Collectors.toList());

        return Map.of("waiting", waitingQueue, "active", activeSessions, "invited", invitedSessions, "declined",
                declinedSessions);
    }

    // ── Messaging ──

    /**
     * Send a message in a chat session.
     * Only allowed in ACTIVE sessions (or the first message from a student in
     * WAITING).
     */
    @Transactional
    public ChatMessageResponse sendMessage(ChatMessageRequest request) {
        if (request.getContent() == null || request.getContent().isBlank()) {
            throw new IllegalArgumentException("Message content cannot be empty.");
        }
        if (request.getContent().length() > 5000) {
            throw new IllegalArgumentException("Message content must not exceed 5000 characters.");
        }
        if (!"student".equals(request.getSenderType()) && !"professional".equals(request.getSenderType())) {
            throw new IllegalArgumentException("senderType must be 'student' or 'professional'.");
        }

        ChatSession session = findSession(request.getSessionId());

        // Students can message in WAITING (initial message) or ACTIVE sessions
        // Professionals can only message in ACTIVE sessions
        if ("professional".equals(request.getSenderType()) && !"ACTIVE".equals(session.getStatus())) {
            throw new IllegalStateException("Professionals can only message in ACTIVE sessions.");
        }
        if ("CLOSED".equals(session.getStatus())) {
            throw new IllegalStateException("Cannot send messages in a CLOSED session.");
        }

        String messageId = "msg-" + Long.toString(System.currentTimeMillis(), 36)
                + "-" + UUID.randomUUID().toString().substring(0, 6);

        boolean isDelivered = false;
        if ("ACTIVE".equals(session.getStatus())) {
            if ("student".equals(request.getSenderType())) {
                isDelivered = fallbackResponseService.isProfessionalOnline(session.getProfessionalId());
            } else if ("professional".equals(request.getSenderType())) {
                isDelivered = true;
            }
        }

        ChatMessage message = ChatMessage.builder()
                .messageId(messageId)
                .sessionId(session.getSessionId())
                .senderType(request.getSenderType())
                .senderName(request.getSenderName())
                .content(request.getContent())
                .read(false)
                .delivered(isDelivered)
                .build();

        messageRepository.save(message);

        // Update session message count
        session.setMessageCount(session.getMessageCount() + 1);
        sessionRepository.save(session);

        log.info("Message sent: messageId={}, sessionId={}, sender={}/{}",
                messageId, session.getSessionId(), request.getSenderType(), request.getSenderName());

        // ── Automated Fallback Response ──
        // When a student sends a message, check if a fallback is needed
        if ("student".equals(request.getSenderType())) {
            fallbackResponseService.recordStudentHeartbeat(session.getSessionId());
            triggerFallbackIfNeeded(session, request.getContent());
        }

        return toMessageResponse(message);
    }

    /**
     * Get all messages in a session (chronological order).
     * Optionally marks messages as read for the given viewer type.
     */
    @Transactional
    public List<ChatMessageResponse> getMessages(String sessionId, String viewerType) {
        findSession(sessionId); // verify session exists

        List<ChatMessage> messages = messageRepository.findBySessionIdOrderBySentAtAsc(sessionId);

        // Mark messages as read and delivered for the viewer
        if (viewerType != null) {
            if ("student".equals(viewerType)) {
                fallbackResponseService.recordStudentHeartbeat(sessionId);
            }
            for (ChatMessage msg : messages) {
                boolean modified = false;
                if ("professional".equals(viewerType)) {
                    // Professional reads all incoming student messages and system notification
                    // messages
                    if (!"professional".equals(msg.getSenderType())) {
                        if (!msg.isDelivered()) {
                            msg.setDelivered(true);
                            modified = true;
                        }
                        if (!msg.isRead()) {
                            msg.setRead(true);
                            modified = true;
                        }
                    }
                } else if ("student".equals(viewerType)) {
                    // Student marks non-student messages as read, except system notifications meant
                    // for the professional
                    boolean isSystemNotificationForProfessional = "system".equals(msg.getSenderType())
                            && msg.getContent() != null
                            && msg.getContent().contains("accepted the invitation");

                    if (!"student".equals(msg.getSenderType()) && !isSystemNotificationForProfessional) {
                        if (!msg.isDelivered()) {
                            msg.setDelivered(true);
                            modified = true;
                        }
                        if (!msg.isRead()) {
                            msg.setRead(true);
                            modified = true;
                        }
                    }
                }
                if (modified) {
                    messageRepository.save(msg);
                }
            }
        }

        return messages.stream()
                .map(this::toMessageResponse)
                .collect(Collectors.toList());
    }

    // ── Analytics ──

    @Transactional(readOnly = true)
    public ChatStatsResponse getStats() {
        long total = sessionRepository.count();
        List<Object[]> statusRows = sessionRepository.countByStatus();

        long waiting = 0, active = 0, closed = 0;
        List<ChatStatsResponse.StatusCount> statusDist = new ArrayList<>();
        for (Object[] row : statusRows) {
            String status = (String) row[0];
            long count = (Long) row[1];
            statusDist.add(new ChatStatsResponse.StatusCount(status, count));
            switch (status) {
                case "WAITING" -> waiting = count;
                case "ACTIVE" -> active = count;
                case "CLOSED" -> closed = count;
            }
        }

        long crisis = sessionRepository.countByCrisisFlagTrue();
        Double avgMessages = sessionRepository.avgMessageCountClosed();

        return ChatStatsResponse.builder()
                .totalSessions(total)
                .waitingSessions(waiting)
                .activeSessions(active)
                .closedSessions(closed)
                .crisisSessions(crisis)
                .avgMessagesPerSession(avgMessages)
                .statusDistribution(statusDist)
                .build();
    }

    // ── Fallback Logic ──

    /**
     * Checks if a fallback auto-response should be triggered after a student
     * message.
     * Triggers when:
     * - Session is WAITING (no professional assigned)
     * - Session is ACTIVE but the assigned professional is offline
     */
    private void triggerFallbackIfNeeded(ChatSession session, String messageContent) {
        boolean shouldFallback = fallbackResponseService.shouldTriggerFallback(
                session.getStatus(), session.getProfessionalId());

        if (!shouldFallback)
            return;

        boolean isCrisis = messageContent != null && crisisKeywordService.isCrisis(messageContent);

        // Ethical rule: Automated notices must NEVER spam on every student message.
        // Send at most one system away acknowledgment per session, unless crisis
        // keywords require emergency hotline safety.
        long existingSystemNotices = messageRepository.countBySessionIdAndSenderType(
                session.getSessionId(), "system");

        if (existingSystemNotices > 0 && !isCrisis) {
            log.debug("System notice already sent for session {}. Skipping duplicate auto-reply.",
                    session.getSessionId());
            return;
        }

        // Count existing student messages to determine if this is the first
        long studentMsgCount = messageRepository.countBySessionIdAndSenderType(
                session.getSessionId(), "student");
        boolean isFirstMessage = studentMsgCount <= 1;

        FallbackResponseService.FallbackResult fallback = fallbackResponseService.generateFallback(
                session.getEmotionTag(),
                session.getEnergyScore(),
                messageContent,
                session.getStatus(),
                isFirstMessage);

        if (fallback == null || fallback.message() == null || fallback.message().isBlank()) {
            return;
        }

        // Insert system fallback message
        String fbMessageId = "fb-" + Long.toString(System.currentTimeMillis(), 36)
                + "-" + UUID.randomUUID().toString().substring(0, 6);

        ChatMessage fallbackMsg = ChatMessage.builder()
                .messageId(fbMessageId)
                .sessionId(session.getSessionId())
                .senderType("system")
                .senderName("System Notice")
                .content(fallback.message())
                .read(false)
                .build();

        messageRepository.save(fallbackMsg);
        session.setMessageCount(session.getMessageCount() + 1);
        sessionRepository.save(session);

        // If crisis was detected in the message, escalate the session
        if (fallback.crisisDetected()) {
            if (!session.isCrisisFlag()) {
                session.setCrisisFlag(true);
                sessionRepository.save(session);
            }
            triggerCrisisChatAlert(
                    session.getSessionId(),
                    session.getStudentPseudonym(),
                    messageContent != null && !messageContent.isBlank() ? messageContent : session.getTopic(),
                    session.getEmotionTag(),
                    session.getEnergyScore());
            log.warn("Crisis escalation via fallback: sessionId={}", session.getSessionId());
        }

        log.info("Fallback auto-reply sent: sessionId={}, type={}, crisis={}",
                session.getSessionId(), fallback.responseType(), fallback.crisisDetected());
    }

    // ── Private helpers ──

    private void triggerCrisisChatAlert(String sessionId, String pseudonym, String topic, String emotionTag,
            Integer energyScore) {
        CrisisAlertService alertService = crisisAlertServiceProvider.getIfAvailable();
        if (alertService != null) {
            alertService.alertCrisisChat(sessionId, pseudonym, topic, emotionTag, energyScore);
        }
    }

    private ChatSession findSession(String sessionId) {
        return sessionRepository.findBySessionId(sessionId)
                .orElseThrow(() -> new NoSuchElementException("Chat session not found: " + sessionId));
    }

    private ChatSessionResponse toSessionResponse(ChatSession s, long unreadCount) {
        boolean isStudentOnline = fallbackResponseService.isStudentOnline(s.getSessionId());
        boolean isProfessionalOnline = s.getProfessionalId() != null && !s.getProfessionalId().isBlank()
                ? fallbackResponseService.isProfessionalOnline(s.getProfessionalId())
                : fallbackResponseService.isAnyProfessionalOnline();
        return ChatSessionResponse.builder()
                .sessionId(s.getSessionId())
                .studentPseudonym(s.getStudentPseudonym())
                .studentUserId(s.getStudentUserId())
                .professionalId(s.getProfessionalId())
                .professionalName(s.getProfessionalName())
                .status(s.getStatus())
                .topic(s.getTopic())
                .emotionTag(s.getEmotionTag())
                .energyScore(s.getEnergyScore())
                .crisisFlag(s.isCrisisFlag())
                .messageCount(s.getMessageCount())
                .unreadCount(unreadCount)
                .closedBy(s.getClosedBy())
                .declineReason(s.getDeclineReason())
                .carePackageExerciseCode(s.getCarePackageExerciseCode())
                .carePackageExerciseTitle(s.getCarePackageExerciseTitle())
                .carePackageNote(s.getCarePackageNote())
                .carePackageWalkInInfo(s.getCarePackageWalkInInfo())
                .carePackageSentAt(s.getCarePackageSentAt())
                .carePackageSentBy(s.getCarePackageSentBy())
                .studentOnline(isStudentOnline)
                .professionalOnline(isProfessionalOnline)
                .createdAt(s.getCreatedAt())
                .acceptedAt(s.getAcceptedAt())
                .closedAt(s.getClosedAt())
                .build();
    }

    private ChatMessageResponse toMessageResponse(ChatMessage m) {
        return ChatMessageResponse.builder()
                .messageId(m.getMessageId())
                .sessionId(m.getSessionId())
                .senderType(m.getSenderType())
                .senderName(m.getSenderName())
                .content(m.getContent())
                .read(m.isRead())
                .delivered(m.isDelivered() || m.isRead())
                .sentAt(m.getSentAt())
                .build();
    }

    private String generatePseudonym() {
        Random random = new Random();
        String seed = PSEUDONYM_SEEDS.get(random.nextInt(PSEUDONYM_SEEDS.size()));
        int number = random.nextInt(9000) + 1000;
        return "Anon-" + seed + "-" + number;
    }
}
