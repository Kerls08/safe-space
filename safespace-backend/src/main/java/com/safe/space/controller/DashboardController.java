package com.safe.space.controller;

import com.safe.space.dto.*;
import com.safe.space.model.User;
import com.safe.space.service.DashboardService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Map;

/**
 * Psychometrician Monitoring Dashboard REST controller.
 *
 * Provides aggregated clinical telemetry and flexible date-range
 * Situationer report generation for Counseling Staff.
 */
@RestController
@RequestMapping("/api/dashboard")
public class DashboardController {

    private final DashboardService dashboardService;

    public DashboardController(DashboardService dashboardService) {
        this.dashboardService = dashboardService;
    }

    @GetMapping("/overview")
    public ResponseEntity<DashboardOverviewResponse> getOverview() {
        return ResponseEntity.ok(dashboardService.getOverview());
    }

    @GetMapping("/alerts")
    public ResponseEntity<DashboardAlertsResponse> getAlerts() {
        return ResponseEntity.ok(dashboardService.getAlerts());
    }

    @GetMapping("/trends")
    public ResponseEntity<DashboardTrendsResponse> getTrends(
            @RequestParam(defaultValue = "30") int days) {
        int clampedDays = Math.max(1, Math.min(366, days));
        return ResponseEntity.ok(dashboardService.getTrends(clampedDays));
    }

    /**
     * Formal Situationer Report for USTP Balubal Counseling Staff.
     * Supports both standard calendar-month queries (year + month) and
     * flexible custom date-range queries (startDate + endDate in YYYY-MM-DD).
     */
    @GetMapping("/monthly-report")
    public ResponseEntity<MonthlyReportResponse> getMonthlyReport(
            @RequestParam(required = false) Integer year,
            @RequestParam(required = false) Integer month,
            @RequestParam(required = false) String startDate,
            @RequestParam(required = false) String endDate,
            HttpServletRequest request) {

        User currentUser = (User) request.getAttribute("auth.user");

        if ((startDate != null && !startDate.isBlank()) || (endDate != null && !endDate.isBlank())) {
            if (startDate == null || startDate.isBlank() || endDate == null || endDate.isBlank()) {
                throw new IllegalArgumentException("Both startDate and endDate (YYYY-MM-DD) are required for a custom range.");
            }
            try {
                LocalDate start = LocalDate.parse(startDate.trim());
                LocalDate end = LocalDate.parse(endDate.trim());
                return ResponseEntity.ok(dashboardService.getSituationerReport(start, end, currentUser));
            } catch (DateTimeParseException ex) {
                throw new IllegalArgumentException("Invalid date format. Expected YYYY-MM-DD.");
            }
        }

        int targetYear = (year != null && year > 0) ? year : LocalDate.now().getYear();
        int targetMonth = (month != null && month >= 1 && month <= 12) ? month : LocalDate.now().getMonthValue();
        return ResponseEntity.ok(dashboardService.getMonthlyReport(targetYear, targetMonth, currentUser));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> handleBadRequest(IllegalArgumentException ex) {
        return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
    }
}
