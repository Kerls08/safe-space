package com.safe.space.service;

import com.safe.space.dto.ChatSessionRequest;
import com.safe.space.dto.ChatSessionResponse;
import com.safe.space.model.CrisisAlert;
import com.safe.space.model.Post;
import com.safe.space.model.User;
import com.safe.space.repository.ChatSessionRepository;
import com.safe.space.repository.CrisisAlertRepository;
import com.safe.space.repository.PostRepository;
import com.safe.space.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
class DeclinedOutreachAlternativeTest {

    @Autowired
    private CrisisAlertService crisisAlertService;

    @Autowired
    private AnonymousChatService chatService;

    @Autowired
    private CrisisAlertRepository alertRepository;

    @Autowired
    private ChatSessionRepository sessionRepository;

    @Autowired
    private PostRepository postRepository;

    @Autowired
    private UserRepository userRepository;

    private User student;
    private User counselorOne;
    private User counselorTwo;

    @BeforeEach
    void setUp() {
        student = userRepository.save(User.builder()
                .username("student_decline_test")
                .institutionalId("2024-88001")
                .passwordHash("hashed")
                .fullName("Test Student")
                .email("student_decline@test.edu")
                .role("STUDENT")
                .active(true)
                .build());

        counselorOne = userRepository.save(User.builder()
                .username("rpm_counselor_one")
                .institutionalId("EMP-8801")
                .passwordHash("hashed")
                .fullName("Lead Psychometrician, RPM")
                .email("rpm1@test.edu")
                .role("SUPER_ADMIN")
                .active(true)
                .build());

        counselorTwo = userRepository.save(User.builder()
                .username("rgc_counselor_two")
                .institutionalId("EMP-8802")
                .passwordHash("hashed")
                .fullName("Guidance Counselor, RGC")
                .email("rgc2@test.edu")
                .role("PROFESSIONAL")
                .active(true)
                .build());
    }

    @Test
    void repeatedDeclinesTrackCumulativeCountAndPreserveStatusOnStudentDelete() {
        String pseudonym = "Anon-River-7711";
        postRepository.save(Post.builder()
                .postId("post-decline-1")
                .pseudonym(pseudonym)
                .ownerUsername(student.getUsername())
                .content("Overwhelmed with exams and sleepless nights")
                .emotionTag("Anxious")
                .energyScore(9)
                .build());

        CrisisAlert alert = crisisAlertService.alertHighEnergyPost(
                "post-decline-1", pseudonym, "Overwhelmed with exams and sleepless nights", "Anxious", 9);
        assertNotNull(alert);

        // 1st outreach invite -> declined with boundary reason
        Map<String, Object> invite1 = crisisAlertService.initiateChatFromAlert(
                alert.getAlertId(), counselorOne.getUsername(), counselorOne.getFullName(), false);
        assertEquals("invite_sent", invite1.get("status"));
        String sessionId1 = String.valueOf(invite1.get("sessionId"));

        ChatSessionResponse declined1 = chatService.declineInvite(
                sessionId1, student.getUsername(), "Prefer self-guided coping tools");
        assertEquals("DECLINED", declined1.getStatus());
        assertEquals("Prefer self-guided coping tools", declined1.getDeclineReason());

        // Student clears the declined invite from their chat sidebar; alert must stay DECLINED
        chatService.deleteSession(sessionId1, student.getUsername(), student.getInstitutionalId(), "STUDENT", pseudonym);

        List<Map<String, Object>> declinedQueueAfterFirst = crisisAlertService.getDeclinedAlerts();
        Map<String, Object> caseAfterFirst = declinedQueueAfterFirst.stream()
                .filter(m -> pseudonym.equals(m.get("pseudonym")))
                .findFirst()
                .orElseThrow();
        assertEquals("DECLINED", caseAfterFirst.get("outreachStatus"));
        assertEquals(1, ((Number) caseAfterFirst.get("declineCount")).intValue());
        assertEquals(Boolean.FALSE, caseAfterFirst.get("repeatedDecline"));

        // Non-forced re-invite must trigger guardrail with declineCount = 1
        Map<String, Object> guardCheck = crisisAlertService.initiateChatFromAlert(
                alert.getAlertId(), counselorOne.getUsername(), counselorOne.getFullName(), false);
        assertEquals("recently_declined", guardCheck.get("status"));
        assertEquals(1, ((Number) guardCheck.get("declineCount")).intValue());

        // Forced 2nd outreach invite -> declined again -> repeatedDecline becomes true (declineCount = 2)
        Map<String, Object> invite2 = crisisAlertService.initiateChatFromAlert(
                alert.getAlertId(), counselorOne.getUsername(), counselorOne.getFullName(), true);
        assertEquals("invite_sent", invite2.get("status"));
        String sessionId2 = String.valueOf(invite2.get("sessionId"));

        chatService.declineInvite(sessionId2, student.getUsername(), "Not ready to talk live yet");

        List<Map<String, Object>> declinedQueueAfterSecond = crisisAlertService.getDeclinedAlerts();
        Map<String, Object> caseAfterSecond = declinedQueueAfterSecond.stream()
                .filter(m -> pseudonym.equals(m.get("pseudonym")))
                .findFirst()
                .orElseThrow();
        assertEquals("DECLINED", caseAfterSecond.get("outreachStatus"));
        assertEquals(2, ((Number) caseAfterSecond.get("declineCount")).intValue());
        assertEquals(Boolean.TRUE, caseAfterSecond.get("repeatedDecline"));
        assertEquals("Not ready to talk live yet", caseAfterSecond.get("lastDeclineReason"));

        Map<String, Object> stats = crisisAlertService.getAlertStats();
        assertTrue(((Number) stats.get("declinedCases")).longValue() >= 1);
        assertTrue(((Number) stats.get("repeatedDeclinedCases")).longValue() >= 1);
    }

    @Test
    void alternativeCarePathwaysSupportCarePackageReassignmentAndVoluntaryStudentChat() {
        String pseudonym = "Anon-Sage-8822";
        postRepository.save(Post.builder()
                .postId("post-altcare-1")
                .pseudonym(pseudonym)
                .ownerUsername(student.getUsername())
                .content("Exhausted from academic pressure and feeling alone")
                .emotionTag("Sad")
                .energyScore(8)
                .build());

        CrisisAlert alert = crisisAlertService.alertHighEnergyPost(
                "post-altcare-1", pseudonym, "Exhausted from academic pressure and feeling alone", "Sad", 8);

        Map<String, Object> invite = crisisAlertService.initiateChatFromAlert(
                alert.getAlertId(), counselorOne.getUsername(), counselorOne.getFullName(), false);
        chatService.declineInvite(String.valueOf(invite.get("sessionId")), student.getUsername(), "Just needed to vent right now");

        // 1. Dispatch Asynchronous Care Package
        Map<String, Object> careRes = crisisAlertService.applyAlternativeCare(
                alert.getAlertId(),
                counselorOne.getUsername(),
                Map.of(
                        "actionType", "CARE_PACKAGE",
                        "careNote", "Your space is respected. Try this grounding check-in whenever helpful.",
                        "exerciseCode", "grounding-54321",
                        "exerciseTitle", "5-4-3-2-1 Sensory Grounding",
                        "walkInInfo", "Guidance Office Room 204, Mon-Fri 8:00 AM to 5:00 PM"
                )
        );
        assertEquals("care_package_sent", careRes.get("status"));

        // Verify student sees the one-way CARE_PACKAGE in their sessions
        List<ChatSessionResponse> studentSessions = chatService.getStudentSessionsByUserId(student.getUsername());
        ChatSessionResponse carePkg = studentSessions.stream()
                .filter(s -> "CARE_PACKAGE".equals(s.getStatus()))
                .findFirst()
                .orElseThrow();
        assertEquals("grounding-54321", carePkg.getCarePackageExerciseCode());
        assertEquals("5-4-3-2-1 Sensory Grounding", carePkg.getCarePackageExerciseTitle());
        assertTrue(carePkg.getUnreadCount() >= 1);

        // Verify alert reflects ALT_CARE_SENT in Declined Outreach queue
        Map<String, Object> updatedAlert = crisisAlertService.getAlertById(alert.getAlertId());
        assertEquals("ALT_CARE_SENT", updatedAlert.get("outreachStatus"));
        assertEquals("CARE_PACKAGE_SENT", updatedAlert.get("alternativeAction"));

        // 2. Reassign case to another Counseling Staff colleague without forcing a new invite
        Map<String, Object> reassignRes = crisisAlertService.applyAlternativeCare(
                alert.getAlertId(),
                counselorOne.getUsername(),
                Map.of(
                        "actionType", "REASSIGN_COUNSELOR",
                        "targetUsername", counselorTwo.getUsername(),
                        "handoffNote", "Student prefers self-guided pacing; Guidance Counselor assigned for passive follow-up.",
                        "sendGentleInvite", false
                )
        );
        assertEquals("reassigned", reassignRes.get("status"));
        Map<String, Object> afterReassign = crisisAlertService.getAlertById(alert.getAlertId());
        assertEquals(counselorTwo.getUsername(), afterReassign.get("acknowledgedBy"));
        assertEquals("REASSIGNED_COUNSELOR", afterReassign.get("alternativeAction"));

        // 3. Ensure CARE_PACKAGE session does NOT block student from starting a voluntary WAITING chat later
        ChatSessionRequest voluntaryReq = new ChatSessionRequest();
        voluntaryReq.setPseudonym(pseudonym);
        voluntaryReq.setStudentUserId(student.getUsername());
        voluntaryReq.setTopic("Ready to talk now");
        voluntaryReq.setEmotionTag("Anxious");
        voluntaryReq.setEnergyScore(6);
        voluntaryReq.setForceNew(false);

        ChatSessionResponse voluntarySession = chatService.createSession(voluntaryReq);
        assertEquals("WAITING", voluntarySession.getStatus());
    }
}
