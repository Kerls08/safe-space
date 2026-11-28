package com.safe.space.service;

import com.safe.space.dto.MonthlyReportResponse;
import com.safe.space.model.Post;
import com.safe.space.model.User;
import com.safe.space.repository.PostRepository;
import com.safe.space.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
class DashboardReportRangeTest {

    @Autowired
    private DashboardService dashboardService;

    @Autowired
    private PostRepository postRepository;

    @Autowired
    private UserRepository userRepository;

    @Test
    @DisplayName("Full calendar month preserves monthly Situationer title and reference code")
    void fullMonthPreservesMonthlyFormat() {
        MonthlyReportResponse res = dashboardService.getSituationerReport(
                LocalDate.of(2026, 11, 1),
                LocalDate.of(2026, 11, 30),
                null
        );
        assertFalse(res.isCustomRange());
        assertEquals(30L, res.getTotalDays());
        assertEquals("MONTHLY STUDENT MENTAL HEALTH & EMOTIONAL SITUATIONER", res.getReportTitle());
        assertEquals("USTP-BAL-2026-11", res.getReferenceCode());
    }

    @Test
    @DisplayName("Custom date range filters strictly within bounds and applies RA 10173 small-cohort masking")
    void customRangeFiltersPostsAndMasksSmallCohorts() {
        userRepository.save(User.builder()
                .institutionalId("2023-90001")
                .username("stud-lone")
                .passwordHash("hash")
                .fullName("Student Lone")
                .role("STUDENT")
                .department("BS Food Technology")
                .yearLevel("4th Year")
                .active(true)
                .build());

        postRepository.save(Post.builder()
                .postId("p-in-range")
                .ownerUsername("stud-lone")
                .pseudonym("CalmWillow")
                .content("Exam week feels heavy")
                .emotionTag("Anxious")
                .energyScore(7)
                .flagged(false)
                .severity("NONE")
                .reviewed(false)
                .createdAt(LocalDateTime.of(2026, 11, 15, 10, 30))
                .build());

        postRepository.save(Post.builder()
                .postId("p-out-range")
                .ownerUsername("stud-lone")
                .pseudonym("CalmWillow")
                .content("Earlier post outside range")
                .emotionTag("Happy")
                .energyScore(3)
                .flagged(false)
                .severity("NONE")
                .reviewed(false)
                .createdAt(LocalDateTime.of(2026, 11, 2, 9, 0))
                .build());

        MonthlyReportResponse res = dashboardService.getSituationerReport(
                LocalDate.of(2026, 11, 10),
                LocalDate.of(2026, 11, 20),
                null
        );

        assertTrue(res.isCustomRange());
        assertEquals(11L, res.getTotalDays());
        assertEquals(1L, res.getTotalExpressions());
        assertEquals("USTP-BAL-20261110-20261120", res.getReferenceCode());
        assertTrue(res.isSmallCohortMasked(), "Single-student department on 11-day window should be de-identified");
        assertNotNull(res.getPrivacyAdvisory());
        assertEquals("Aggregated Small Cohorts (De-Identified < 3 Students)",
                res.getDepartmentBreakdown().get(0).getDepartment());
    }

    @Test
    @DisplayName("Rejects inverted date range and spans exceeding 366 days")
    void validatesDateRangeBounds() {
        assertThrows(IllegalArgumentException.class, () ->
                dashboardService.getSituationerReport(
                        LocalDate.of(2026, 11, 20),
                        LocalDate.of(2026, 11, 10),
                        null
                )
        );

        assertThrows(IllegalArgumentException.class, () ->
                dashboardService.getSituationerReport(
                        LocalDate.of(2025, 1, 1),
                        LocalDate.of(2026, 6, 1),
                        null
                )
        );
    }
}
