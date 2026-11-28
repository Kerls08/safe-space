package com.safe.space.service;

import com.safe.space.dto.CalmDownExerciseDTO;
import com.safe.space.dto.CalmDownPrescription;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
class CalmDownKitServiceTest {

    @Autowired
    private CalmDownKitService calmDownKitService;

    @Test
    @DisplayName("Seeds clinically vetted default exercises and prescribes crisis-safe grounding on crisis text")
    void seedsDefaultsAndPrescribesCrisisSafeOnCrisis() {
        List<CalmDownExerciseDTO> active = calmDownKitService.getActiveExercisesForUser("student1");
        assertTrue(active.size() >= 6, "Should seed baseline exercises");

        CalmDownPrescription crisisRx = calmDownKitService.prescribe(
                3, "Sad", "post-1", "gusto naku mamatay", "student1");
        assertTrue(crisisRx.isCrisisDetected());
        assertEquals("grounding", crisisRx.getKitType());
        assertNotNull(crisisRx.getExercise());
        assertTrue(crisisRx.getExercise().isCrisisSafe());
    }

    @Test
    @DisplayName("Enforces physiological breath-hold safety limit when Counseling Staff creates breathing exercise")
    void enforcesPhysiologicalBreathingBounds() {
        CalmDownExerciseDTO unsafeHold = CalmDownExerciseDTO.builder()
                .title("Unsafe Breath Hold")
                .modality("BREATHING")
                .minEnergy(3)
                .maxEnergy(7)
                .inhaleSeconds(4)
                .holdSeconds(25) // Unsafe > 10s
                .exhaleSeconds(4)
                .holdAfterExhaleSeconds(0)
                .recommendedCycles(4)
                .build();

        IllegalArgumentException ex = assertThrows(
                IllegalArgumentException.class,
                () -> calmDownKitService.createExercise(unsafeHold, "counselor1")
        );
        assertTrue(ex.getMessage().toLowerCase().contains("physiological safety limit"));
    }

    @Test
    @DisplayName("Prevents deactivating the last active crisis-safe exercise")
    void preventsDeactivatingLastCrisisSafeExercise() {
        List<CalmDownExerciseDTO> crisisSafeExercises = calmDownKitService.getAllExercisesForStaff().stream()
                .filter(e -> e.isActive() && e.isCrisisSafe())
                .toList();
        assertFalse(crisisSafeExercises.isEmpty());

        // Deactivate all except the last one
        for (int i = 0; i < crisisSafeExercises.size() - 1; i++) {
            calmDownKitService.toggleExerciseActive(crisisSafeExercises.get(i).getId(), false, "counselor1");
        }

        CalmDownExerciseDTO lastCrisisSafe = crisisSafeExercises.get(crisisSafeExercises.size() - 1);
        assertThrows(
                IllegalArgumentException.class,
                () -> calmDownKitService.toggleExerciseActive(lastCrisisSafe.getId(), false, "counselor1")
        );
    }

    @Test
    @DisplayName("Applies student comfort preferences (skip breath hold + pinned priority) and isolates private journal")
    void appliesStudentPreferencesAndPrivateJournal() {
        calmDownKitService.updateStudentPreferences("studentA", Map.of(
                "preferredPace", "GENTLE",
                "skipBreathHold", true,
                "pinnedExerciseCodes", List.of("pmr-5-step")
        ));

        List<CalmDownExerciseDTO> list = calmDownKitService.getActiveExercisesForUser("studentA");
        assertEquals("pmr-5-step", list.get(0).getExerciseCode(), "Pinned exercise should appear first");

        CalmDownExerciseDTO box = list.stream()
                .filter(e -> "box-breathing-444".equals(e.getExerciseCode()))
                .findFirst()
                .orElseThrow();
        assertEquals(0, box.getHoldSeconds(), "Skip breath hold comfort toggle should zero hold phases");
        assertEquals(0, box.getHoldAfterExhaleSeconds());

        Map<String, Object> saved = calmDownKitService.saveJournalEntry("studentA", Map.of(
                "exerciseCode", "three-good-things",
                "exerciseTitle", "3 Good Things Journal",
                "entries", List.of(Map.of("prompt", "Prompt 1", "response", "Quiet coffee before class"))
        ));
        assertNotNull(saved.get("id"));

        assertEquals(1, calmDownKitService.getJournalEntries("studentA").size());
        assertEquals(0, calmDownKitService.getJournalEntries("studentB").size(), "Journal must be strictly isolated per student");

        calmDownKitService.deleteJournalEntry("studentA", ((Number) saved.get("id")).longValue());
        assertEquals(0, calmDownKitService.getJournalEntries("studentA").size(), "Student can permanently erase own entry");
    }

    @Test
    @DisplayName("Counseling Staff can create and edit custom multilingual grounding exercise dynamically")
    void staffCanCreateAndEditDynamicGroundingExercise() {
        CalmDownExerciseDTO created = calmDownKitService.createExercise(
                CalmDownExerciseDTO.builder()
                        .title("Bisaya Grounding Check-In")
                        .subtitle("Kalmado nga pag-ila sa palibot.")
                        .rationale("Makatabang sa pagpakalma kung bug-at ang gibati.")
                        .modality("GROUNDING")
                        .emotionTags("Anxious,Sad")
                        .minEnergy(7)
                        .maxEnergy(10)
                        .crisisSafe(true)
                        .priority(3)
                        .steps(List.of(
                                Map.of("count", 3, "sense", "SEE", "prompt", "3 butang nga makita",
                                        "desc", "Tan-awa ang palibot.", "items", List.of("1. Lamesa", "2. Suga", "3. Libro"))
                        ))
                        .completionMessage("Padayon sa pag-amping.")
                        .build(),
                "psychometrician1"
        );

        assertNotNull(created.getId());
        assertEquals(1, created.getSteps().size());
        assertEquals("3 butang nga makita", created.getSteps().get(0).get("prompt"));

        CalmDownPrescription rx = calmDownKitService.prescribe(8, "Anxious", "post-99", "Kapoy kaayo sa klase", "student1");
        assertEquals("Bisaya Grounding Check-In", rx.getExerciseTitle());
    }
}
