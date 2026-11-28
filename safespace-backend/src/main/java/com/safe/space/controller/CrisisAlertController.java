package com.safe.space.controller;

import com.safe.space.repository.UserRepository;
import com.safe.space.service.CrisisAlertService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.NoSuchElementException;

/**
 * Crisis Alert REST controller.
 *
 * RBAC:
 * - GET /api/alerts → PROFESSIONAL, ADMIN (active alerts)
 * - GET /api/alerts/unresolved → PROFESSIONAL, ADMIN (active + acknowledged)
 * - GET /api/alerts/history → PROFESSIONAL, ADMIN (all statuses)
 * - GET /api/alerts/stats → PROFESSIONAL, ADMIN (dashboard stats)
 * - GET /api/alerts/trends → PROFESSIONAL, ADMIN (daily trends)
 * - GET /api/alerts/{alertId} → PROFESSIONAL, ADMIN (single alert)
 * - PUT /api/alerts/{id}/ack → PROFESSIONAL, ADMIN (acknowledge)
 * - PUT /api/alerts/{id}/resolve → PROFESSIONAL, ADMIN (resolve)
 * - PUT /api/alerts/{id}/escalate→ PROFESSIONAL, ADMIN (escalate)
 */
@RestController
@RequestMapping("/api/alerts")
@RequiredArgsConstructor
@Slf4j
public class CrisisAlertController {

    private final CrisisAlertService alertService;
    private final UserRepository userRepository;

    // ── Read Endpoints ──

    /**
     * Get all active alerts, prioritized by severity then time.
     */
    @GetMapping
    public ResponseEntity<?> getActiveAlerts(HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        if (!isProfessionalOrAdmin(role)) {
            return forbidden("Only professionals and admins can view alerts.");
        }
        return ResponseEntity.ok(alertService.getActiveAlerts());
    }

    /**
     * Get all in-progress alerts (ACKNOWLEDGED status).
     */
    @GetMapping("/in-progress")
    public ResponseEntity<?> getInProgressAlerts(HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        return ResponseEntity.ok(alertService.getInProgressAlerts());
    }

    /**
     * Get all unresolved alerts where counseling outreach was declined or routed to alternative care.
     */
    @GetMapping("/declined")
    public ResponseEntity<?> getDeclinedAlerts(HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        return ResponseEntity.ok(alertService.getDeclinedAlerts());
    }

    /**
     * Get all unresolved alerts (ACTIVE + ACKNOWLEDGED).
     */
    @GetMapping("/unresolved")
    public ResponseEntity<?> getUnresolvedAlerts(HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        return ResponseEntity.ok(alertService.getUnresolvedAlerts());
    }

    /**
     * Get alert history with optional status filter.
     */
    @GetMapping("/history")
    public ResponseEntity<?> getAlertHistory(
            @RequestParam(required = false, defaultValue = "ALL") String status,
            HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        return ResponseEntity.ok(alertService.getAlertHistory(status));
    }

    /**
     * Get alert statistics for the dashboard.
     */
    @GetMapping("/stats")
    public ResponseEntity<?> getAlertStats(HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        return ResponseEntity.ok(alertService.getAlertStats());
    }

    /**
     * Get daily alert trends for charting.
     */
    @GetMapping("/trends")
    public ResponseEntity<?> getAlertTrends(
            @RequestParam(defaultValue = "30") int days,
            HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        return ResponseEntity.ok(alertService.getAlertTrends(days));
    }

    /**
     * Get a single alert by its alertId.
     */
    @GetMapping("/{alertId}")
    public ResponseEntity<?> getAlert(
            @PathVariable String alertId,
            HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        return ResponseEntity.ok(alertService.getAlertById(alertId));
    }

    // ── Action Endpoints ──

    /**
     * Acknowledge an alert (professional has seen it).
     */
    @PutMapping("/{alertId}/acknowledge")
    public ResponseEntity<?> acknowledgeAlert(
            @PathVariable String alertId,
            HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        String username = (String) request.getAttribute("auth.username");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        return ResponseEntity.ok(toMap(alertService.acknowledgeAlert(alertId, username)));
    }

    /**
     * Resolve an alert (issue has been handled).
     */
    @PutMapping("/{alertId}/resolve")
    public ResponseEntity<?> resolveAlert(
            @PathVariable String alertId,
            @RequestBody(required = false) Map<String, String> body,
            HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        String username = (String) request.getAttribute("auth.username");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        String notes = body != null ? body.getOrDefault("notes", "") : "";
        return ResponseEntity.ok(toMap(alertService.resolveAlert(alertId, username, notes)));
    }

    /**
     * Escalate an alert (requires higher-level intervention).
     */
    @PutMapping("/{alertId}/escalate")
    public ResponseEntity<?> escalateAlert(
            @PathVariable String alertId,
            @RequestBody(required = false) Map<String, String> body,
            HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        String username = (String) request.getAttribute("auth.username");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        String notes = body != null ? body.getOrDefault("notes", "") : "";
        return ResponseEntity.ok(toMap(alertService.escalateAlert(alertId, username, notes)));
    }

    /**
     * Quick-resolve an alert where the student declined outreach (vent only).
     */
    @PutMapping("/{alertId}/quick-resolve-declined")
    public ResponseEntity<?> quickResolveDeclined(
            @PathVariable String alertId,
            HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        String username = (String) request.getAttribute("auth.username");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        String notes = "Student exercised autonomy to vent only (outreach declined). Verified safe to monitor, no acute escalation required.";
        return ResponseEntity.ok(toMap(alertService.resolveAlert(alertId, username, notes)));
    }

    /**
     * Initiate a chat session from a crisis alert.
     * Creates a session on behalf of the student and auto-accepts it for the
     * professional.
     */
    @PostMapping("/{alertId}/chat")
    public ResponseEntity<?> initiateChatFromAlert(
            @PathVariable String alertId,
            @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        String username = (String) request.getAttribute("auth.username");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        String professionalName = body != null && body.get("professionalName") != null 
                ? String.valueOf(body.get("professionalName")) : username;
        boolean force = body != null && Boolean.parseBoolean(String.valueOf(body.getOrDefault("force", "false")));

        Map<String, Object> result = alertService.initiateChatFromAlert(alertId, username, professionalName, force);
        return ResponseEntity.ok(result);
    }

    /**
     * Execute an alternative non-intrusive support pathway when a student declines live consultation:
     * - CARE_PACKAGE: send one-way self-guided Calm-Down Kit recommendation + optional walk-in info
     * - REASSIGN_COUNSELOR: transfer case to another Counseling Staff member
     * - PASSIVE_MONITORING: place repeatedly declining non-lethal case under observational watch
     */
    @PostMapping("/{alertId}/alternative-care")
    public ResponseEntity<?> applyAlternativeCare(
            @PathVariable String alertId,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        String username = (String) request.getAttribute("auth.username");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        Map<String, Object> result = alertService.applyAlternativeCare(alertId, username, body != null ? body : Map.of());
        return ResponseEntity.ok(result);
    }

    /**
     * Resolve all active/acknowledged alerts for a student pseudonym (Case Resolution).
     */
    @PutMapping("/resolve-case/{pseudonym}")
    public ResponseEntity<?> resolveCase(
            @PathVariable String pseudonym,
            @RequestBody(required = false) Map<String, String> body,
            HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        String username = (String) request.getAttribute("auth.username");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        String notes = body != null ? body.getOrDefault("notes", "") : "";
        var resolved = alertService.resolveAllForPseudonym(pseudonym, username, notes);
        return ResponseEntity.ok(Map.of(
                "resolvedCount", resolved.size(),
                "pseudonym", pseudonym,
                "message", "Successfully resolved all active alerts for " + pseudonym));
    }

    /**
     * Acknowledge all active alerts for a student pseudonym.
     */
    @PutMapping("/ack-case/{pseudonym}")
    public ResponseEntity<?> ackCase(
            @PathVariable String pseudonym,
            HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        String username = (String) request.getAttribute("auth.username");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        var acked = alertService.acknowledgeAllForPseudonym(pseudonym, username);
        return ResponseEntity.ok(Map.of(
                "acknowledgedCount", acked.size(),
                "pseudonym", pseudonym,
                "message", "Successfully acknowledged all active alerts for " + pseudonym));
    }

    /**
     * Archive a resolved or escalated alert/case.
     */
    @PutMapping("/{alertId}/archive")
    public ResponseEntity<?> archiveAlert(
            @PathVariable String alertId,
            HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        String username = (String) request.getAttribute("auth.username");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        return ResponseEntity.ok(alertService.archiveAlertOrCase(alertId, username));
    }

    /**
     * Restore / unarchive an alert/case back to active history.
     */
    @PutMapping("/{alertId}/unarchive")
    public ResponseEntity<?> unarchiveAlert(
            @PathVariable String alertId,
            HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        String username = (String) request.getAttribute("auth.username");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        return ResponseEntity.ok(alertService.unarchiveAlertOrCase(alertId, username));
    }

    /**
     * Permanently delete a resolved or escalated alert/case.
     */
    @DeleteMapping("/{alertId}")
    public ResponseEntity<?> deleteAlert(
            @PathVariable String alertId,
            HttpServletRequest request) {
        String role = (String) request.getAttribute("auth.role");
        String username = (String) request.getAttribute("auth.username");
        if (!isProfessionalOrAdmin(role))
            return forbidden("Access denied.");

        return ResponseEntity.ok(alertService.deleteAlertOrCase(alertId, username));
    }

    // ── Helpers ──

    private boolean isProfessionalOrAdmin(String role) {
        return "PROFESSIONAL".equalsIgnoreCase(role)
                || "SUPER_ADMIN".equalsIgnoreCase(role)
                || "ADMIN".equalsIgnoreCase(role);
    }

    private ResponseEntity<Map<String, String>> forbidden(String message) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", message));
    }

    private Map<String, Object> toMap(com.safe.space.model.CrisisAlert alert) {
        Map<String, Object> map = new java.util.LinkedHashMap<>();
        map.put("alertId", alert.getAlertId());
        map.put("alertType", alert.getAlertType());
        map.put("severity", alert.getSeverity());
        map.put("status", alert.getStatus());
        map.put("title", alert.getTitle());
        map.put("message", alert.getMessage());
        map.put("acknowledgedBy", alert.getAcknowledgedBy());
        String ackByName = alert.getAcknowledgedBy();
        if (ackByName != null && userRepository != null) {
            ackByName = userRepository.findByUsername(alert.getAcknowledgedBy())
                    .map(com.safe.space.model.User::getFullName)
                    .orElse(alert.getAcknowledgedBy());
        }
        map.put("acknowledgedByName", ackByName);
        map.put("acknowledgedAt", alert.getAcknowledgedAt());
        map.put("resolvedBy", alert.getResolvedBy());
        String resByName = alert.getResolvedBy();
        if (resByName != null && userRepository != null) {
            resByName = userRepository.findByUsername(alert.getResolvedBy())
                    .map(com.safe.space.model.User::getFullName)
                    .orElse(alert.getResolvedBy());
        }
        map.put("resolvedByName", resByName);
        map.put("resolvedAt", alert.getResolvedAt());
        map.put("resolutionNotes", alert.getResolutionNotes());
        return map;
    }

    @ExceptionHandler(NoSuchElementException.class)
    public ResponseEntity<Map<String, String>> handleNotFound(NoSuchElementException ex) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", ex.getMessage()));
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<Map<String, String>> handleBadState(IllegalStateException ex) {
        return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, String>> handleGeneralError(Exception ex) {
        log.error("CrisisAlertController error: ", ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", ex.getMessage() != null ? ex.getMessage() : "An unexpected error occurred"));
    }
}
