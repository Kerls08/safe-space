package com.safe.space.controller;

import com.safe.space.dto.CalmDownCompletionRequest;
import com.safe.space.dto.CalmDownExerciseDTO;
import com.safe.space.dto.CalmDownPrescription;
import com.safe.space.dto.CalmDownStatsResponse;
import com.safe.space.service.CalmDownKitService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;

/**
 * REST controller for the dynamic, customizable Calm-Down Kit.
 *
 * Separates student personalization & private journaling from Counseling Staff
 * clinical intervention management via strict role verification.
 */
@RestController
@RequestMapping("/api/calm-down")
@RequiredArgsConstructor
public class CalmDownKitController {

    private static final Set<String> STAFF_ROLES = Set.of("PROFESSIONAL", "SUPER_ADMIN", "ADMIN");

    private final CalmDownKitService calmDownKitService;

    // ══════════════════════════════════════════════════════════════════
    //  Student & Shared Delivery Endpoints
    // ══════════════════════════════════════════════════════════════════

    @GetMapping("/exercises")
    public ResponseEntity<List<CalmDownExerciseDTO>> getActiveExercises(HttpServletRequest request) {
        String username = getUsername(request);
        return ResponseEntity.ok(calmDownKitService.getActiveExercisesForUser(username));
    }

    @PostMapping("/prescribe")
    public ResponseEntity<CalmDownPrescription> prescribe(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        int energyScore = getInt(body, "energyScore", 5);
        String emotionTag = getString(body, "emotionTag", "Neutral");
        String postId = getString(body, "postId", null);
        String content = getString(body, "content", null);
        String username = getUsername(request);

        if (energyScore < 1 || energyScore > 10) {
            throw new IllegalArgumentException("energyScore must be between 1 and 10.");
        }

        CalmDownPrescription prescription = calmDownKitService.prescribe(
                energyScore, emotionTag, postId, content, username);
        return ResponseEntity.status(HttpStatus.CREATED).body(prescription);
    }

    @PostMapping("/start")
    public ResponseEntity<Map<String, Object>> startStandaloneSession(@RequestBody Map<String, Object> body) {
        String exerciseCode = getString(body, "exerciseCode", null);
        String emotionTag = getString(body, "emotionTag", "Self-Guided");
        int energyScore = getInt(body, "energyScore", 5);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(calmDownKitService.startStandaloneSession(exerciseCode, emotionTag, energyScore));
    }

    @PostMapping("/complete")
    public ResponseEntity<Map<String, Object>> completeSession(
            @RequestBody CalmDownCompletionRequest request) {
        if (request.getSessionId() == null || request.getSessionId().isBlank()) {
            throw new IllegalArgumentException("sessionId is required.");
        }
        return ResponseEntity.ok(calmDownKitService.completeSession(request));
    }

    // ══════════════════════════════════════════════════════════════════
    //  Student Personalization & Private Journal (Owner-Only)
    // ══════════════════════════════════════════════════════════════════

    @GetMapping("/preferences")
    public ResponseEntity<Map<String, Object>> getPreferences(HttpServletRequest request) {
        return ResponseEntity.ok(calmDownKitService.getStudentPreferences(getUsername(request)));
    }

    @PutMapping("/preferences")
    public ResponseEntity<Map<String, Object>> updatePreferences(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        return ResponseEntity.ok(calmDownKitService.updateStudentPreferences(getUsername(request), body));
    }

    @GetMapping("/journal")
    public ResponseEntity<List<Map<String, Object>>> getJournalEntries(HttpServletRequest request) {
        return ResponseEntity.ok(calmDownKitService.getJournalEntries(getUsername(request)));
    }

    @PostMapping("/journal")
    public ResponseEntity<Map<String, Object>> saveJournalEntry(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(calmDownKitService.saveJournalEntry(getUsername(request), body));
    }

    @DeleteMapping("/journal/{id}")
    public ResponseEntity<Map<String, String>> deleteJournalEntry(
            @PathVariable Long id,
            HttpServletRequest request) {
        calmDownKitService.deleteJournalEntry(getUsername(request), id);
        return ResponseEntity.ok(Map.of("message", "Journal reflection permanently deleted."));
    }

    // ══════════════════════════════════════════════════════════════════
    //  Counseling Staff Management & Analytics (Clinical Staff Only)
    // ══════════════════════════════════════════════════════════════════

    @GetMapping("/stats")
    public ResponseEntity<?> getStats(HttpServletRequest request) {
        if (!isCounselingOrAdmin(request)) {
            return forbiddenStaffOnly();
        }
        return ResponseEntity.ok(calmDownKitService.getStats());
    }

    @GetMapping("/manage/exercises")
    public ResponseEntity<?> getAllForStaff(HttpServletRequest request) {
        if (!isCounselingOrAdmin(request)) {
            return forbiddenStaffOnly();
        }
        return ResponseEntity.ok(calmDownKitService.getAllExercisesForStaff());
    }

    @PostMapping("/manage/exercises")
    public ResponseEntity<?> createExercise(
            @RequestBody CalmDownExerciseDTO dto,
            HttpServletRequest request) {
        if (!isCounselingOrAdmin(request)) {
            return forbiddenStaffOnly();
        }
        CalmDownExerciseDTO created = calmDownKitService.createExercise(dto, getUsername(request));
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping("/manage/exercises/{id}")
    public ResponseEntity<?> updateExercise(
            @PathVariable Long id,
            @RequestBody CalmDownExerciseDTO dto,
            HttpServletRequest request) {
        if (!isCounselingOrAdmin(request)) {
            return forbiddenStaffOnly();
        }
        return ResponseEntity.ok(calmDownKitService.updateExercise(id, dto, getUsername(request)));
    }

    @PutMapping("/manage/exercises/{id}/toggle")
    public ResponseEntity<?> toggleExercise(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        if (!isCounselingOrAdmin(request)) {
            return forbiddenStaffOnly();
        }
        boolean active = body.get("active") == null || Boolean.parseBoolean(body.get("active").toString());
        return ResponseEntity.ok(calmDownKitService.toggleExerciseActive(id, active, getUsername(request)));
    }

    @DeleteMapping("/manage/exercises/{id}")
    public ResponseEntity<?> deleteExercise(
            @PathVariable Long id,
            HttpServletRequest request) {
        if (!isCounselingOrAdmin(request)) {
            return forbiddenStaffOnly();
        }
        calmDownKitService.deleteExercise(id, getUsername(request));
        return ResponseEntity.ok(Map.of("message", "Exercise deleted permanently."));
    }

    // ── Helpers ──

    private String getUsername(HttpServletRequest request) {
        Object attr = request.getAttribute("auth.username");
        return attr != null ? attr.toString() : null;
    }

    private boolean isCounselingOrAdmin(HttpServletRequest request) {
        Object roleObj = request.getAttribute("auth.role");
        if (roleObj == null) return false;
        return STAFF_ROLES.contains(roleObj.toString().trim().toUpperCase());
    }

    private ResponseEntity<Map<String, String>> forbiddenStaffOnly() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                "error", "Access denied. Only Counseling Staff can manage Calm-Down Kit interventions."
        ));
    }

    private int getInt(Map<String, Object> body, String key, int defaultVal) {
        Object val = body.get(key);
        if (val instanceof Number n) return n.intValue();
        if (val instanceof String s) {
            try { return Integer.parseInt(s); } catch (Exception ignored) {}
        }
        return defaultVal;
    }

    private String getString(Map<String, Object> body, String key, String defaultVal) {
        Object val = body.get(key);
        return val != null ? val.toString() : defaultVal;
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> handleValidation(IllegalArgumentException ex) {
        return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
    }

    @ExceptionHandler(NoSuchElementException.class)
    public ResponseEntity<Map<String, String>> handleNotFound(NoSuchElementException ex) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", ex.getMessage()));
    }
}
