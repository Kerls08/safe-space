package com.safe.space.service;

import com.safe.space.dto.CalmDownCompletionRequest;
import com.safe.space.dto.CalmDownExerciseDTO;
import com.safe.space.dto.CalmDownPrescription;
import com.safe.space.dto.CalmDownStatsResponse;
import com.safe.space.model.CalmDownExercise;
import com.safe.space.model.CalmDownSession;
import com.safe.space.model.StudentCalmDownPreference;
import com.safe.space.model.StudentJournalEntry;
import com.safe.space.model.WellnessResource;
import com.safe.space.repository.CalmDownExerciseRepository;
import com.safe.space.repository.CalmDownSessionRepository;
import com.safe.space.repository.StudentCalmDownPreferenceRepository;
import com.safe.space.repository.StudentJournalEntryRepository;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Dynamic, ethically safeguarded Calm-Down Kit engine.
 *
 * Combines Counseling Staff curation (database-driven interventions, emotion/energy
 * rules, crisis-safe guardrails, physiological timing limits) with Student
 * comfort customization (pinned kit exercises, comfortable pace, breath-hold skip,
 * and private erasable reflective journaling).
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class CalmDownKitService {

    private static final Set<String> VALID_MODALITIES = Set.of(
            "BREATHING", "GROUNDING", "MUSCLE", "JOURNAL", "AFFIRMATION"
    );

    private static final Set<String> VALID_PACES = Set.of(
            "GENTLE", "STANDARD", "SLOW"
    );

    private final CalmDownSessionRepository sessionRepository;
    private final CalmDownExerciseRepository exerciseRepository;
    private final StudentCalmDownPreferenceRepository preferenceRepository;
    private final StudentJournalEntryRepository journalRepository;
    private final CrisisKeywordService crisisKeywordService;
    private final ResourceLinkerService resourceLinkerService;

    @PostConstruct
    @Transactional
    public void ensureDefaultExercisesSeeded() {
        if (exerciseRepository.count() > 0) {
            return;
        }
        log.info("Seeding default clinically vetted Calm-Down Kit exercises...");

        List<CalmDownExercise> defaults = List.of(
                CalmDownExercise.builder()
                        .exerciseCode("grounding-54321")
                        .title("5-4-3-2-1 Sensory Grounding")
                        .subtitle("Anchor attention in the present room using five physical senses.")
                        .rationale("High emotional intensity can feel overwhelming. Orienting to concrete sensory details helps stabilize attention in the present moment.")
                        .modality("GROUNDING")
                        .icon("fas fa-hand")
                        .emotionTags("")
                        .minEnergy(7)
                        .maxEnergy(10)
                        .crisisSafe(true)
                        .priority(5)
                        .stepsJson(toJson(List.of(
                                Map.of("count", 5, "sense", "SEE", "prompt", "5 things you can see",
                                        "desc", "Look around your space and notice five ordinary objects in view.",
                                        "items", List.of("1. Something in front of you", "2. A surface or wall nearby", "3. An object within arm's reach", "4. A source of light or shadow", "5. One small detail you had not noticed")),
                                Map.of("count", 4, "sense", "TOUCH", "prompt", "4 things you can feel",
                                        "desc", "Notice four physical sensations against your hands, feet, or posture.",
                                        "items", List.of("1. Both feet resting on the floor", "2. Fabric of your clothing", "3. Support of the chair or desk", "4. Temperature of the air on your skin")),
                                Map.of("count", 3, "sense", "HEAR", "prompt", "3 sounds you can hear",
                                        "desc", "Pause quietly and identify three distinct sounds near or far.",
                                        "items", List.of("1. A steady background hum or fan", "2. A distant sound outside", "3. The sound of your own breathing")),
                                Map.of("count", 2, "sense", "SMELL", "prompt", "2 scents around you",
                                        "desc", "Breathe gently through your nose and notice two familiar scents.",
                                        "items", List.of("1. Fresh air, paper, or soap nearby", "2. A familiar everyday scent")),
                                Map.of("count", 1, "sense", "TASTE", "prompt", "1 taste you notice",
                                        "desc", "Notice one neutral taste right now, or take a slow sip of water.",
                                        "items", List.of("1. Water, mint, or a neutral breath"))
                        )))
                        .completionMessage("You completed the grounding check-in. If distress remains high, campus counseling and crisis lines remain available.")
                        .active(true)
                        .systemDefault(true)
                        .createdBy("SYSTEM")
                        .build(),

                CalmDownExercise.builder()
                        .exerciseCode("box-breathing-444")
                        .title("Slow Box Breathing")
                        .subtitle("Steady four-part breath pacing to regulate physical tension.")
                        .rationale("Moderate emotional intensity often speeds up breathing. A steady, balanced rhythm helps settle autonomic arousal.")
                        .modality("BREATHING")
                        .icon("fas fa-wind")
                        .emotionTags("Anxious,Frustrated,Angry,Neutral")
                        .minEnergy(4)
                        .maxEnergy(7)
                        .crisisSafe(false)
                        .priority(10)
                        .inhaleSeconds(4)
                        .holdSeconds(4)
                        .exhaleSeconds(4)
                        .holdAfterExhaleSeconds(4)
                        .recommendedCycles(4)
                        .allowSkipHold(true)
                        .stepsJson(toJson(List.of(
                                Map.of("phase", "inhale", "label", "Inhale", "instruction", "Breathe in gently through your nose."),
                                Map.of("phase", "hold", "label", "Hold", "instruction", "Pause comfortably without straining."),
                                Map.of("phase", "exhale", "label", "Exhale", "instruction", "Exhale slowly and evenly through your mouth."),
                                Map.of("phase", "holdAfterExhale", "label", "Rest", "instruction", "Rest quietly before the next breath.")
                        )))
                        .completionMessage("Well done taking a steady pause for your breathing.")
                        .active(true)
                        .systemDefault(true)
                        .createdBy("SYSTEM")
                        .build(),

                CalmDownExercise.builder()
                        .exerciseCode("relaxing-breath-478")
                        .title("Extended Exhale Breathing")
                        .subtitle("Longer exhale cadence designed to ease acute restlessness.")
                        .rationale("Extending the exhale relative to the inhale encourages parasympathetic calm when tension runs high.")
                        .modality("BREATHING")
                        .icon("fas fa-lungs")
                        .emotionTags("Anxious,Angry,Sad,Frustrated")
                        .minEnergy(6)
                        .maxEnergy(9)
                        .crisisSafe(true)
                        .priority(15)
                        .inhaleSeconds(4)
                        .holdSeconds(4)
                        .exhaleSeconds(6)
                        .holdAfterExhaleSeconds(0)
                        .recommendedCycles(4)
                        .allowSkipHold(true)
                        .stepsJson(toJson(List.of(
                                Map.of("phase", "inhale", "label", "Inhale", "instruction", "Inhale quietly through your nose."),
                                Map.of("phase", "hold", "label", "Pause", "instruction", "Hold gently if comfortable, or enable Skip Hold."),
                                Map.of("phase", "exhale", "label", "Slow Exhale", "instruction", "Release the breath slowly and unhurriedly.")
                        )))
                        .completionMessage("Notice how your shoulders and jaw feel after slowing your exhale.")
                        .active(true)
                        .systemDefault(true)
                        .createdBy("SYSTEM")
                        .build(),

                CalmDownExercise.builder()
                        .exerciseCode("pmr-5-step")
                        .title("Progressive Muscle Relaxation")
                        .subtitle("Release physical tightness step by step across five muscle groups.")
                        .rationale("Frustration and stress often collect in the hands, shoulders, and jaw. Gentle contrast between tension and release helps the body let go.")
                        .modality("MUSCLE")
                        .icon("fas fa-person")
                        .emotionTags("Angry,Frustrated,Anxious")
                        .minEnergy(4)
                        .maxEnergy(8)
                        .crisisSafe(false)
                        .priority(20)
                        .stepsJson(toJson(List.of(
                                Map.of("target", "Hands and Forearms", "tenseSeconds", 5, "releaseSeconds", 10,
                                        "tenseTip", "Clench both hands moderately without causing pain or cramping.",
                                        "releaseTip", "Unclench your fingers completely and notice warmth returning to your palms."),
                                Map.of("target", "Shoulders and Neck", "tenseSeconds", 5, "releaseSeconds", 10,
                                        "tenseTip", "Lift both shoulders gently toward your ears and hold steady.",
                                        "releaseTip", "Let your shoulders drop down fully and rest heavy."),
                                Map.of("target", "Forehead and Jaw", "tenseSeconds", 5, "releaseSeconds", 10,
                                        "tenseTip", "Squint gently and press your lips together without clenching your teeth hard.",
                                        "releaseTip", "Unclench your jaw, part your teeth slightly, and smooth your forehead."),
                                Map.of("target", "Chest and Upper Back", "tenseSeconds", 5, "releaseSeconds", 10,
                                        "tenseTip", "Draw a steady breath and gently draw your shoulder blades back.",
                                        "releaseTip", "Exhale slowly and let your upper back settle into the chair."),
                                Map.of("target", "Feet and Calves", "tenseSeconds", 5, "releaseSeconds", 10,
                                        "tenseTip", "Press your heels lightly against the floor and flex your toes.",
                                        "releaseTip", "Release your feet completely and let your legs rest still.")
                        )))
                        .completionMessage("Take one final unhurried breath and notice where your body feels lighter.")
                        .active(true)
                        .systemDefault(true)
                        .createdBy("SYSTEM")
                        .build(),

                CalmDownExercise.builder()
                        .exerciseCode("three-good-things")
                        .title("3 Good Things Journal")
                        .subtitle("Record three small, concrete moments of steadiness or gratitude.")
                        .rationale("Quiet written reflection helps broaden perspective during low-to-moderate emotional heaviness.")
                        .modality("JOURNAL")
                        .icon("fas fa-pen")
                        .emotionTags("Sad,Lonely,Neutral,Relieved,Happy")
                        .minEnergy(1)
                        .maxEnergy(6)
                        .crisisSafe(false)
                        .priority(25)
                        .stepsJson(toJson(List.of(
                                Map.of("prompt", "One small moment or person that brought comfort today",
                                        "placeholder", "Write a brief private note..."),
                                Map.of("prompt", "Something ordinary you appreciated seeing, hearing, or tasting",
                                        "placeholder", "Even a quiet break or warm drink counts..."),
                                Map.of("prompt", "One effort you made today, however small",
                                        "placeholder", "Getting through a difficult class, resting, or asking for help...")
                        )))
                        .completionMessage("Saved privately to your account. Only you can view or delete your journal entries.")
                        .active(true)
                        .systemDefault(true)
                        .createdBy("SYSTEM")
                        .build(),

                CalmDownExercise.builder()
                        .exerciseCode("mindful-affirmations")
                        .title("Grounded Reflection Prompts")
                        .subtitle("Read non-judgmental reminders paired with a brief self-check prompt.")
                        .rationale("At lower emotional intensity, a brief reflective pause supports steady self-awareness without pressure.")
                        .modality("AFFIRMATION")
                        .icon("fas fa-compass")
                        .emotionTags("Sad,Lonely,Neutral,Relieved,Happy")
                        .minEnergy(1)
                        .maxEnergy(4)
                        .crisisSafe(false)
                        .priority(12)
                        .stepsJson(toJson(List.of(
                                Map.of("quote", "You do not have to resolve everything today. Taking the next manageable step is enough.",
                                        "prompt", "What is one manageable step you can take in the next hour?"),
                                Map.of("quote", "Rest is part of recovery, not a reward you have to earn first.",
                                        "prompt", "What kind of brief rest does your mind or body need right now?"),
                                Map.of("quote", "Difficult afternoons do not erase the progress you have already made.",
                                        "prompt", "Think of a past challenge you navigated. What helped you get through it?"),
                                Map.of("quote", "Your feelings are valid signals, and you do not have to carry them alone.",
                                        "prompt", "Who is one trusted person or campus support you can reach out to if needed?")
                        )))
                        .completionMessage("Thank you for pausing to check in with yourself.")
                        .active(true)
                        .systemDefault(true)
                        .createdBy("SYSTEM")
                        .build()
        );

        exerciseRepository.saveAll(defaults);
    }

    // ══════════════════════════════════════════════════════════════════
    //  1. Student Delivery & Personalization
    // ══════════════════════════════════════════════════════════════════

    @Transactional
    public List<CalmDownExerciseDTO> getActiveExercisesForUser(String username) {
        ensureDefaultExercisesSeeded();
        StudentCalmDownPreference pref = getOrDefaultPreference(username);
        Set<String> pinnedCodes = parseCsvSet(pref.getPinnedExerciseCodes());

        List<CalmDownExercise> activeList = exerciseRepository.findByActiveTrueOrderByPriorityAscTitleAsc();
        return activeList.stream()
                .map(ex -> applyStudentComfortToDto(toDto(ex, pinnedCodes.contains(ex.getExerciseCode())), pref))
                .sorted(Comparator
                        .comparing(CalmDownExerciseDTO::isPinned).reversed()
                        .thenComparingInt(CalmDownExerciseDTO::getPriority)
                        .thenComparing(CalmDownExerciseDTO::getTitle, String.CASE_INSENSITIVE_ORDER))
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getStudentPreferences(String username) {
        StudentCalmDownPreference pref = getOrDefaultPreference(username);
        return Map.of(
                "pinnedExerciseCodes", new ArrayList<>(parseCsvSet(pref.getPinnedExerciseCodes())),
                "preferredPace", pref.getPreferredPace(),
                "skipBreathHold", pref.isSkipBreathHold(),
                "preferredModality", pref.getPreferredModality()
        );
    }

    @Transactional
    public Map<String, Object> updateStudentPreferences(String username, Map<String, Object> body) {
        if (username == null || username.isBlank()) {
            throw new IllegalArgumentException("Authenticated user required to save preferences.");
        }

        StudentCalmDownPreference pref = preferenceRepository.findByUsername(username)
                .orElseGet(() -> StudentCalmDownPreference.builder().username(username).build());

        if (body.containsKey("preferredPace") && body.get("preferredPace") != null) {
            String pace = body.get("preferredPace").toString().trim().toUpperCase();
            if (!VALID_PACES.contains(pace)) {
                throw new IllegalArgumentException("Preferred pace must be GENTLE, STANDARD, or SLOW.");
            }
            pref.setPreferredPace(pace);
        }

        if (body.containsKey("skipBreathHold") && body.get("skipBreathHold") != null) {
            pref.setSkipBreathHold(Boolean.parseBoolean(body.get("skipBreathHold").toString()));
        }

        if (body.containsKey("preferredModality") && body.get("preferredModality") != null) {
            String mod = body.get("preferredModality").toString().trim().toUpperCase();
            if (!"ANY".equals(mod) && !VALID_MODALITIES.contains(mod)) {
                throw new IllegalArgumentException("Invalid preferred modality.");
            }
            pref.setPreferredModality(mod);
        }

        if (body.containsKey("pinnedExerciseCodes")) {
            Object raw = body.get("pinnedExerciseCodes");
            List<String> codes = new ArrayList<>();
            if (raw instanceof Collection<?> col) {
                for (Object item : col) {
                    if (item != null && !item.toString().isBlank()) {
                        codes.add(item.toString().trim());
                    }
                }
            } else if (raw instanceof String s) {
                codes.addAll(parseCsvSet(s));
            }
            pref.setPinnedExerciseCodes(codes.stream().distinct().limit(10).collect(Collectors.joining(",")));
        }

        preferenceRepository.save(pref);
        return getStudentPreferences(username);
    }

    // ── Private Student Journal (Strict Confidentiality + Erasure) ──

    @Transactional(readOnly = true)
    public List<Map<String, Object>> getJournalEntries(String username) {
        if (username == null || username.isBlank()) {
            return List.of();
        }
        return journalRepository.findTop30ByUsernameOrderByCreatedAtDesc(username).stream()
                .map(entry -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("id", entry.getId());
                    item.put("exerciseCode", entry.getExerciseCode());
                    item.put("exerciseTitle", entry.getExerciseTitle());
                    item.put("entries", parseStepsJson(entry.getEntriesJson()));
                    item.put("createdAt", entry.getCreatedAt());
                    return item;
                })
                .collect(Collectors.toList());
    }

    @Transactional
    public Map<String, Object> saveJournalEntry(String username, Map<String, Object> body) {
        if (username == null || username.isBlank()) {
            throw new IllegalArgumentException("Authenticated user required to save private journal reflections.");
        }

        String exerciseCode = body.get("exerciseCode") != null ? body.get("exerciseCode").toString().trim() : "three-good-things";
        String exerciseTitle = body.get("exerciseTitle") != null ? body.get("exerciseTitle").toString().trim() : "3 Good Things Journal";

        Object rawEntries = body.get("entries");
        List<Map<String, Object>> cleaned = new ArrayList<>();
        StringBuilder combinedText = new StringBuilder();

        if (rawEntries instanceof List<?> list) {
            for (Object obj : list) {
                if (obj instanceof Map<?, ?> m) {
                    String prompt = m.get("prompt") != null ? m.get("prompt").toString().trim() : "";
                    String response = m.get("response") != null ? m.get("response").toString().trim() : "";
                    if (!response.isBlank()) {
                        if (response.length() > 1000) {
                            response = response.substring(0, 1000);
                        }
                        cleaned.add(Map.of("prompt", prompt, "response", response));
                        combinedText.append(response).append(' ');
                    }
                }
            }
        }

        if (cleaned.isEmpty()) {
            throw new IllegalArgumentException("Write at least one reflection before saving.");
        }

        StudentJournalEntry saved = journalRepository.save(StudentJournalEntry.builder()
                .username(username)
                .exerciseCode(truncate(exerciseCode, 80))
                .exerciseTitle(truncate(exerciseTitle, 160))
                .entriesJson(toJson(cleaned))
                .build());

        // Ethical non-intrusive safety check: journal remains private, but if crisis phrases appear,
        // return immediate crisis helpline options directly to the student.
        boolean supportNotice = crisisKeywordService.isCrisis(combinedText.toString());
        List<CalmDownPrescription.Resource> supportResources = supportNotice
                ? buildResources("grounding", true)
                : List.of();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", saved.getId());
        result.put("createdAt", saved.getCreatedAt());
        result.put("supportNotice", supportNotice);
        result.put("supportResources", supportResources);
        result.put("message", "Reflection saved privately to your account.");
        return result;
    }

    @Transactional
    public void deleteJournalEntry(String username, Long entryId) {
        if (username == null || username.isBlank()) {
            throw new IllegalArgumentException("Authenticated user required.");
        }
        StudentJournalEntry entry = journalRepository.findByIdAndUsername(entryId, username)
                .orElseThrow(() -> new NoSuchElementException("Journal reflection not found."));
        journalRepository.delete(entry);
    }

    // ══════════════════════════════════════════════════════════════════
    //  2. Counseling Staff Management (Dynamic Curation + Clinical Ethics)
    // ══════════════════════════════════════════════════════════════════

    @Transactional
    public List<CalmDownExerciseDTO> getAllExercisesForStaff() {
        ensureDefaultExercisesSeeded();
        return exerciseRepository.findAllByOrderByPriorityAscTitleAsc().stream()
                .map(ex -> toDto(ex, false))
                .collect(Collectors.toList());
    }

    @Transactional
    public CalmDownExerciseDTO createExercise(CalmDownExerciseDTO request, String staffUsername) {
        ensureDefaultExercisesSeeded();
        validateClinicalExercise(request);

        String baseCode = slugify(request.getExerciseCode() != null && !request.getExerciseCode().isBlank()
                ? request.getExerciseCode()
                : request.getTitle());
        String uniqueCode = baseCode;
        int suffix = 2;
        while (exerciseRepository.existsByExerciseCode(uniqueCode)) {
            uniqueCode = truncate(baseCode, 70) + "-" + suffix++;
        }

        CalmDownExercise entity = new CalmDownExercise();
        applyDtoToEntity(request, entity);
        entity.setExerciseCode(uniqueCode);
        entity.setActive(true);
        entity.setSystemDefault(false);
        entity.setCreatedBy(staffUsername != null ? staffUsername : "STAFF");
        entity.setUpdatedBy(staffUsername != null ? staffUsername : "STAFF");

        CalmDownExercise saved = exerciseRepository.save(entity);
        log.info("Counseling staff {} created Calm-Down exercise: code={}, modality={}",
                staffUsername, saved.getExerciseCode(), saved.getModality());
        return toDto(saved, false);
    }

    @Transactional
    public CalmDownExerciseDTO updateExercise(Long id, CalmDownExerciseDTO request, String staffUsername) {
        ensureDefaultExercisesSeeded();
        CalmDownExercise existing = exerciseRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Calm-Down exercise not found: " + id));

        validateClinicalExercise(request);

        // Ethical crisis-safe floor check: if removing crisisSafe from the last active crisis-safe exercise, block it.
        if (existing.isActive() && existing.isCrisisSafe() && !request.isCrisisSafe()) {
            long crisisSafeCount = exerciseRepository.countByActiveTrueAndCrisisSafeTrue();
            if (crisisSafeCount <= 1) {
                throw new IllegalArgumentException(
                        "Clinical safety guardrail: at least one active crisis-safe exercise must remain available for high-distress students.");
            }
        }

        applyDtoToEntity(request, existing);
        existing.setUpdatedBy(staffUsername != null ? staffUsername : "STAFF");

        CalmDownExercise saved = exerciseRepository.save(existing);
        log.info("Counseling staff {} updated Calm-Down exercise: id={}, code={}",
                staffUsername, saved.getId(), saved.getExerciseCode());
        return toDto(saved, false);
    }

    @Transactional
    public CalmDownExerciseDTO toggleExerciseActive(Long id, boolean active, String staffUsername) {
        ensureDefaultExercisesSeeded();
        CalmDownExercise existing = exerciseRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Calm-Down exercise not found: " + id));

        if (!active && existing.isActive() && existing.isCrisisSafe()) {
            long crisisSafeCount = exerciseRepository.countByActiveTrueAndCrisisSafeTrue();
            if (crisisSafeCount <= 1) {
                throw new IllegalArgumentException(
                        "Clinical safety guardrail: cannot deactivate the last active crisis-safe stabilization exercise.");
            }
        }

        existing.setActive(active);
        existing.setUpdatedBy(staffUsername != null ? staffUsername : "STAFF");
        return toDto(exerciseRepository.save(existing), false);
    }

    @Transactional
    public void deleteExercise(Long id, String staffUsername) {
        ensureDefaultExercisesSeeded();
        CalmDownExercise existing = exerciseRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Calm-Down exercise not found: " + id));

        if (existing.isActive() && existing.isCrisisSafe()) {
            long crisisSafeCount = exerciseRepository.countByActiveTrueAndCrisisSafeTrue();
            if (crisisSafeCount <= 1) {
                throw new IllegalArgumentException(
                        "Clinical safety guardrail: cannot delete the last active crisis-safe stabilization exercise.");
            }
        }

        exerciseRepository.delete(existing);
        log.info("Counseling staff {} deleted Calm-Down exercise: id={}, code={}",
                staffUsername, id, existing.getExerciseCode());
    }

    // ══════════════════════════════════════════════════════════════════
    //  3. Adaptive Prescription & Session Analytics
    // ══════════════════════════════════════════════════════════════════

    @Transactional
    public CalmDownPrescription prescribe(int energyScore, String emotionTag, String postId, String content) {
        return prescribe(energyScore, emotionTag, postId, content, null);
    }

    @Transactional
    public CalmDownPrescription prescribe(
            int energyScore, String emotionTag, String postId, String content, String username) {

        ensureDefaultExercisesSeeded();

        boolean crisisDetected = content != null && !content.isBlank() && crisisKeywordService.isCrisis(content);
        StudentCalmDownPreference pref = getOrDefaultPreference(username);
        Set<String> pinnedCodes = parseCsvSet(pref.getPinnedExerciseCodes());

        List<CalmDownExercise> activeExercises = exerciseRepository.findByActiveTrueOrderByPriorityAscTitleAsc();
        CalmDownExercise chosen = selectBestExercise(activeExercises, energyScore, emotionTag, crisisDetected, pref, pinnedCodes);

        CalmDownExerciseDTO exerciseDto = chosen != null
                ? applyStudentComfortToDto(toDto(chosen, pinnedCodes.contains(chosen.getExerciseCode())), pref)
                : null;

        String kitType = mapModalityToLegacyKitType(chosen != null ? chosen.getModality() : null, energyScore, crisisDetected);
        String tierLabel = buildTierLabel(energyScore, crisisDetected);
        String rationale = buildRationale(chosen, energyScore, crisisDetected);

        String sessionId = "calm-" + System.currentTimeMillis()
                + "-" + UUID.randomUUID().toString().substring(0, 8);

        CalmDownPrescription.QuoteContent quoteContent = null;
        CalmDownPrescription.BreathingContent breathingContent = null;
        CalmDownPrescription.GroundingContent groundingContent = null;

        if ("quote".equals(kitType)) {
            quoteContent = buildQuoteContentFromExercise(exerciseDto, emotionTag);
        } else if ("breathing".equals(kitType)) {
            breathingContent = buildBreathingContentFromExercise(exerciseDto, energyScore);
        } else {
            groundingContent = buildGroundingContentFromExercise(exerciseDto);
        }

        List<CalmDownPrescription.Resource> resources = buildResources(kitType, crisisDetected || energyScore >= 8);
        String contentId = truncate(chosen != null ? chosen.getExerciseCode() : kitType, 50);

        CalmDownSession session = CalmDownSession.builder()
                .sessionId(sessionId)
                .postId(postId)
                .energyScore(Math.max(1, Math.min(10, energyScore)))
                .emotionTag(truncate(emotionTag != null ? emotionTag : "Neutral", 20))
                .kitType(truncate(kitType, 20))
                .contentId(contentId)
                .crisisDetected(crisisDetected)
                .completed(false)
                .build();
        sessionRepository.save(session);

        log.info("Calm-Down Kit prescribed: sessionId={}, exercise={}, kitType={}, energy={}, emotion={}, crisis={}",
                sessionId, contentId, kitType, energyScore, emotionTag, crisisDetected);

        return CalmDownPrescription.builder()
                .sessionId(sessionId)
                .kitType(kitType)
                .tierLabel(tierLabel)
                .energyScore(energyScore)
                .emotionTag(emotionTag)
                .crisisDetected(crisisDetected)
                .rationale(rationale)
                .exerciseCode(chosen != null ? chosen.getExerciseCode() : null)
                .exerciseTitle(chosen != null ? chosen.getTitle() : null)
                .modality(chosen != null ? chosen.getModality() : null)
                .exercise(exerciseDto)
                .quoteContent(quoteContent)
                .breathingContent(breathingContent)
                .groundingContent(groundingContent)
                .resources(resources)
                .build();
    }

    /**
     * Starts a standalone Calm-Down Kit session when a student opens an exercise directly.
     */
    @Transactional
    public Map<String, Object> startStandaloneSession(String exerciseCode, String emotionTag, Integer energyScore) {
        ensureDefaultExercisesSeeded();
        CalmDownExercise ex = exerciseCode != null
                ? exerciseRepository.findByExerciseCode(exerciseCode).orElse(null)
                : null;

        int safeEnergy = energyScore != null ? Math.max(1, Math.min(10, energyScore)) : 5;
        String kitType = ex != null
                ? mapModalityToLegacyKitType(ex.getModality(), safeEnergy, false)
                : "breathing";
        String sessionId = "calm-" + System.currentTimeMillis()
                + "-" + UUID.randomUUID().toString().substring(0, 8);

        CalmDownSession session = CalmDownSession.builder()
                .sessionId(sessionId)
                .postId(null)
                .energyScore(safeEnergy)
                .emotionTag(truncate(emotionTag != null && !emotionTag.isBlank() ? emotionTag : "Self-Guided", 20))
                .kitType(truncate(kitType, 20))
                .contentId(truncate(ex != null ? ex.getExerciseCode() : kitType, 50))
                .crisisDetected(false)
                .completed(false)
                .build();
        sessionRepository.save(session);

        return Map.of(
                "sessionId", sessionId,
                "kitType", kitType,
                "exerciseCode", ex != null ? ex.getExerciseCode() : kitType
        );
    }

    @Transactional
    public Map<String, Object> completeSession(CalmDownCompletionRequest request) {
        CalmDownSession session = sessionRepository.findBySessionId(request.getSessionId())
                .orElseThrow(() -> new NoSuchElementException("Session not found: " + request.getSessionId()));

        if (session.isCompleted()) {
            return Map.of("status", "already_completed", "sessionId", session.getSessionId());
        }

        session.setCompleted(true);
        session.setCompletedAt(LocalDateTime.now());

        if (request.getDurationSeconds() != null && request.getDurationSeconds() > 0) {
            session.setDurationSeconds(request.getDurationSeconds());
        }

        if (request.getFeedbackRating() != null) {
            String rating = request.getFeedbackRating().toLowerCase().trim();
            if (List.of("better", "same", "worse").contains(rating)) {
                session.setFeedbackRating(rating);
            }
        }

        sessionRepository.save(session);

        return Map.of(
                "status", "completed",
                "sessionId", session.getSessionId(),
                "kitType", session.getKitType(),
                "message", "Session recorded. Taking steady moments for yourself matters."
        );
    }

    @Transactional(readOnly = true)
    public CalmDownStatsResponse getStats() {
        long total = sessionRepository.count();
        long completed = sessionRepository.countByCompletedTrue();
        long crisis = sessionRepository.countByCrisisDetectedTrue();

        List<Object[]> kitRows = sessionRepository.countByKitType();
        List<CalmDownStatsResponse.KitTypeCount> kitDist = kitRows.stream()
                .map(r -> CalmDownStatsResponse.KitTypeCount.builder()
                        .kitType((String) r[0])
                        .count((Long) r[1])
                        .percent(total > 0 ? roundTwo(((Long) r[1]) * 100.0 / total) : 0)
                        .build())
                .collect(Collectors.toList());

        Map<String, Long> prescribedMap = kitRows.stream()
                .collect(Collectors.toMap(r -> (String) r[0], r -> (Long) r[1]));
        List<Object[]> completedRows = sessionRepository.countCompletedByKitType();
        Map<String, Long> completedMap = completedRows.stream()
                .collect(Collectors.toMap(r -> (String) r[0], r -> (Long) r[1]));

        List<CalmDownStatsResponse.KitTypeCompletion> kitCompletion = prescribedMap.entrySet().stream()
                .map(e -> {
                    long prescribed = e.getValue();
                    long comp = completedMap.getOrDefault(e.getKey(), 0L);
                    return CalmDownStatsResponse.KitTypeCompletion.builder()
                            .kitType(e.getKey())
                            .prescribed(prescribed)
                            .completed(comp)
                            .completionRate(prescribed > 0 ? roundTwo(comp * 100.0 / prescribed) : 0)
                            .build();
                })
                .collect(Collectors.toList());

        List<Object[]> durationRows = sessionRepository.avgDurationByKitType();
        List<CalmDownStatsResponse.KitTypeDuration> kitDuration = durationRows.stream()
                .map(r -> CalmDownStatsResponse.KitTypeDuration.builder()
                        .kitType((String) r[0])
                        .avgDurationSeconds(roundTwo((Double) r[1]))
                        .build())
                .collect(Collectors.toList());

        List<Object[]> feedbackRows = sessionRepository.countByFeedbackRating();
        long totalFeedback = feedbackRows.stream().mapToLong(r -> (Long) r[1]).sum();
        List<CalmDownStatsResponse.FeedbackCount> feedbackDist = feedbackRows.stream()
                .map(r -> CalmDownStatsResponse.FeedbackCount.builder()
                        .rating((String) r[0])
                        .count((Long) r[1])
                        .percent(totalFeedback > 0 ? roundTwo(((Long) r[1]) * 100.0 / totalFeedback) : 0)
                        .build())
                .collect(Collectors.toList());

        List<Object[]> fbByKit = sessionRepository.countFeedbackByKitType();
        List<CalmDownStatsResponse.KitTypeFeedback> feedbackByKitType = fbByKit.stream()
                .map(r -> CalmDownStatsResponse.KitTypeFeedback.builder()
                        .kitType((String) r[0])
                        .rating((String) r[1])
                        .count((Long) r[2])
                        .build())
                .collect(Collectors.toList());

        List<Object[]> dailyRows = sessionRepository.countDailySessions(
                LocalDate.now().minusDays(30).atStartOfDay());
        List<CalmDownStatsResponse.DailyCount> dailyVolume = dailyRows.stream()
                .map(r -> CalmDownStatsResponse.DailyCount.builder()
                        .date(r[0] != null ? r[0].toString() : "")
                        .count(r[1] != null ? (Long) r[1] : 0)
                        .build())
                .collect(Collectors.toList());

        return CalmDownStatsResponse.builder()
                .totalPrescriptions(total)
                .totalCompleted(completed)
                .completionRate(total > 0 ? roundTwo(completed * 100.0 / total) : 0)
                .crisisSessions(crisis)
                .kitTypeDistribution(kitDist)
                .kitTypeCompletion(kitCompletion)
                .kitTypeDuration(kitDuration)
                .feedbackDistribution(feedbackDist)
                .feedbackByKitType(feedbackByKitType)
                .dailyVolume(dailyVolume)
                .build();
    }

    // ══════════════════════════════════════════════════════════════════
    //  Internal Helpers & Ethical Clinical Validation
    // ══════════════════════════════════════════════════════════════════

    private void validateClinicalExercise(CalmDownExerciseDTO dto) {
        if (dto == null) {
            throw new IllegalArgumentException("Exercise payload is required.");
        }
        if (dto.getTitle() == null || dto.getTitle().trim().isEmpty()) {
            throw new IllegalArgumentException("Exercise title is required.");
        }
        String modality = dto.getModality() != null ? dto.getModality().trim().toUpperCase() : "";
        if (!VALID_MODALITIES.contains(modality)) {
            throw new IllegalArgumentException("Modality must be BREATHING, GROUNDING, MUSCLE, JOURNAL, or AFFIRMATION.");
        }

        int minE = dto.getMinEnergy() <= 0 ? 1 : dto.getMinEnergy();
        int maxE = dto.getMaxEnergy() <= 0 ? 10 : dto.getMaxEnergy();
        if (minE < 1 || minE > 10 || maxE < 1 || maxE > 10 || minE > maxE) {
            throw new IllegalArgumentException("Energy threshold range must be between 1 and 10, with minEnergy <= maxEnergy.");
        }

        if ("BREATHING".equals(modality)) {
            int inhale = dto.getInhaleSeconds() != null ? dto.getInhaleSeconds() : 4;
            int hold = dto.getHoldSeconds() != null ? dto.getHoldSeconds() : 4;
            int exhale = dto.getExhaleSeconds() != null ? dto.getExhaleSeconds() : 4;
            int holdAfter = dto.getHoldAfterExhaleSeconds() != null ? dto.getHoldAfterExhaleSeconds() : 0;
            int cycles = dto.getRecommendedCycles() != null ? dto.getRecommendedCycles() : 4;

            if (inhale < 2 || inhale > 10 || exhale < 2 || exhale > 12) {
                throw new IllegalArgumentException(
                        "Physiological safety limit: inhale must be 2–10s and exhale must be 2–12s.");
            }
            if (hold < 0 || hold > 10 || holdAfter < 0 || holdAfter > 10) {
                throw new IllegalArgumentException(
                        "Physiological safety limit: breath-hold phases must not exceed 10 seconds to prevent hyperventilation or panic discomfort.");
            }
            if (cycles < 1 || cycles > 15) {
                throw new IllegalArgumentException("Recommended cycles must be between 1 and 15.");
            }
        } else {
            if (dto.getSteps() == null || dto.getSteps().isEmpty()) {
                throw new IllegalArgumentException("Provide at least one guided step or prompt for this exercise.");
            }
        }
    }

    private void applyDtoToEntity(CalmDownExerciseDTO dto, CalmDownExercise entity) {
        String modality = dto.getModality().trim().toUpperCase();
        entity.setTitle(truncate(dto.getTitle().trim(), 160));
        entity.setSubtitle(dto.getSubtitle() != null ? truncate(dto.getSubtitle().trim(), 300) : "");
        entity.setRationale(dto.getRationale() != null ? truncate(dto.getRationale().trim(), 500) : "");
        entity.setModality(modality);
        entity.setIcon(dto.getIcon() != null && !dto.getIcon().isBlank()
                ? truncate(dto.getIcon().trim(), 60)
                : defaultIconForModality(modality));
        entity.setEmotionTags(normalizeEmotionTags(dto.getEmotionTags()));
        entity.setMinEnergy(dto.getMinEnergy() <= 0 ? 1 : dto.getMinEnergy());
        entity.setMaxEnergy(dto.getMaxEnergy() <= 0 ? 10 : dto.getMaxEnergy());
        entity.setCrisisSafe(dto.isCrisisSafe());
        entity.setPriority(Math.max(1, Math.min(999, dto.getPriority() <= 0 ? 50 : dto.getPriority())));
        entity.setCompletionMessage(dto.getCompletionMessage() != null && !dto.getCompletionMessage().isBlank()
                ? truncate(dto.getCompletionMessage().trim(), 400)
                : "Well done taking a quiet moment for yourself.");

        if ("BREATHING".equals(modality)) {
            int inhale = dto.getInhaleSeconds() != null ? dto.getInhaleSeconds() : 4;
            int hold = dto.getHoldSeconds() != null ? dto.getHoldSeconds() : 4;
            int exhale = dto.getExhaleSeconds() != null ? dto.getExhaleSeconds() : 4;
            int holdAfter = dto.getHoldAfterExhaleSeconds() != null ? dto.getHoldAfterExhaleSeconds() : 0;
            int cycles = dto.getRecommendedCycles() != null ? dto.getRecommendedCycles() : 4;

            entity.setInhaleSeconds(inhale);
            entity.setHoldSeconds(hold);
            entity.setExhaleSeconds(exhale);
            entity.setHoldAfterExhaleSeconds(holdAfter);
            entity.setRecommendedCycles(cycles);
            entity.setAllowSkipHold(dto.isAllowSkipHold());

            if (dto.getSteps() != null && !dto.getSteps().isEmpty()) {
                entity.setStepsJson(toJson(dto.getSteps()));
            } else {
                List<Map<String, Object>> steps = new ArrayList<>();
                steps.add(Map.of("phase", "inhale", "label", "Inhale", "instruction", "Breathe in gently through your nose."));
                if (hold > 0) {
                    steps.add(Map.of("phase", "hold", "label", "Hold", "instruction", "Pause comfortably without straining."));
                }
                steps.add(Map.of("phase", "exhale", "label", "Exhale", "instruction", "Exhale slowly through your mouth."));
                if (holdAfter > 0) {
                    steps.add(Map.of("phase", "holdAfterExhale", "label", "Rest", "instruction", "Rest quietly before the next cycle."));
                }
                entity.setStepsJson(toJson(steps));
            }
        } else {
            entity.setStepsJson(toJson(dto.getSteps() != null ? dto.getSteps() : List.of()));
        }
    }

    private CalmDownExercise selectBestExercise(
            List<CalmDownExercise> candidates,
            int energyScore,
            String emotionTag,
            boolean crisisDetected,
            StudentCalmDownPreference pref,
            Set<String> pinnedCodes) {

        if (candidates == null || candidates.isEmpty()) {
            return null;
        }

        List<CalmDownExercise> pool = crisisDetected
                ? candidates.stream().filter(CalmDownExercise::isCrisisSafe).collect(Collectors.toList())
                : candidates;

        if (pool.isEmpty()) {
            pool = candidates;
        }

        String normEmotion = emotionTag != null ? emotionTag.trim().toLowerCase() : "";

        return pool.stream()
                .max(Comparator.comparingInt((CalmDownExercise ex) -> scoreExercise(
                                ex, energyScore, normEmotion, crisisDetected, pref, pinnedCodes))
                        .thenComparing(Comparator.comparingInt(CalmDownExercise::getPriority).reversed()))
                .orElse(pool.get(0));
    }

    private int scoreExercise(
            CalmDownExercise ex,
            int energyScore,
            String normEmotion,
            boolean crisisDetected,
            StudentCalmDownPreference pref,
            Set<String> pinnedCodes) {

        int score = 0;

        // 1. Clinical crisis escalation takes top priority
        if (crisisDetected || energyScore >= 8) {
            if (ex.isCrisisSafe()) score += 60;
            if ("GROUNDING".equals(ex.getModality())) score += 35;
        } else if (energyScore >= 4) {
            if ("BREATHING".equals(ex.getModality()) || "MUSCLE".equals(ex.getModality())) score += 25;
        } else {
            if ("AFFIRMATION".equals(ex.getModality()) || "JOURNAL".equals(ex.getModality())) score += 25;
        }

        // 2. Energy threshold fit configured by Counseling Staff
        if (energyScore >= ex.getMinEnergy() && energyScore <= ex.getMaxEnergy()) {
            score += 45;
        }

        // 3. Emotion tag fit configured by Counseling Staff
        Set<String> exEmotions = parseCsvSetLower(ex.getEmotionTags());
        if (!normEmotion.isEmpty() && exEmotions.contains(normEmotion)) {
            score += 30;
        } else if (exEmotions.isEmpty()) {
            score += 12; // Universal applicability
        }

        // 4. Student personal preferences (applied safely when not overriding crisis grounding)
        if (!crisisDetected) {
            if (pinnedCodes.contains(ex.getExerciseCode())
                    && energyScore >= ex.getMinEnergy() - 1
                    && energyScore <= ex.getMaxEnergy() + 1) {
                score += 22;
            }
            if (pref != null && pref.getPreferredModality() != null
                    && !"ANY".equalsIgnoreCase(pref.getPreferredModality())
                    && pref.getPreferredModality().equalsIgnoreCase(ex.getModality())) {
                score += 18;
            }
        }

        // 5. Priority weight (lower priority number -> slightly higher tie-breaker)
        score += Math.max(0, 20 - (ex.getPriority() / 5));

        return score;
    }

    private CalmDownExerciseDTO applyStudentComfortToDto(CalmDownExerciseDTO dto, StudentCalmDownPreference pref) {
        if (dto == null || pref == null || !"BREATHING".equals(dto.getModality())) {
            return dto;
        }

        int inhale = dto.getInhaleSeconds() != null ? dto.getInhaleSeconds() : 4;
        int hold = dto.getHoldSeconds() != null ? dto.getHoldSeconds() : 4;
        int exhale = dto.getExhaleSeconds() != null ? dto.getExhaleSeconds() : 4;
        int holdAfter = dto.getHoldAfterExhaleSeconds() != null ? dto.getHoldAfterExhaleSeconds() : 0;

        if ("GENTLE".equalsIgnoreCase(pref.getPreferredPace())) {
            inhale = Math.max(3, inhale - 1);
            exhale = Math.max(3, exhale - 1);
            if (hold > 0) hold = Math.max(2, hold - 1);
            if (holdAfter > 0) holdAfter = Math.max(2, holdAfter - 1);
        } else if ("SLOW".equalsIgnoreCase(pref.getPreferredPace())) {
            inhale = Math.min(8, inhale + 1);
            exhale = Math.min(10, exhale + 1);
        }

        if (pref.isSkipBreathHold() && dto.isAllowSkipHold()) {
            hold = 0;
            holdAfter = 0;
        }

        dto.setInhaleSeconds(inhale);
        dto.setHoldSeconds(hold);
        dto.setExhaleSeconds(exhale);
        dto.setHoldAfterExhaleSeconds(holdAfter);
        return dto;
    }

    private CalmDownExerciseDTO toDto(CalmDownExercise ex, boolean pinned) {
        return CalmDownExerciseDTO.builder()
                .id(ex.getId())
                .exerciseCode(ex.getExerciseCode())
                .title(ex.getTitle())
                .subtitle(ex.getSubtitle())
                .rationale(ex.getRationale())
                .modality(ex.getModality())
                .icon(ex.getIcon())
                .emotionTags(ex.getEmotionTags())
                .minEnergy(ex.getMinEnergy())
                .maxEnergy(ex.getMaxEnergy())
                .crisisSafe(ex.isCrisisSafe())
                .priority(ex.getPriority())
                .inhaleSeconds(ex.getInhaleSeconds())
                .holdSeconds(ex.getHoldSeconds())
                .exhaleSeconds(ex.getExhaleSeconds())
                .holdAfterExhaleSeconds(ex.getHoldAfterExhaleSeconds())
                .recommendedCycles(ex.getRecommendedCycles())
                .allowSkipHold(ex.isAllowSkipHold())
                .steps(parseStepsJson(ex.getStepsJson()))
                .completionMessage(ex.getCompletionMessage())
                .active(ex.isActive())
                .systemDefault(ex.isSystemDefault())
                .pinned(pinned)
                .createdBy(ex.getCreatedBy())
                .updatedBy(ex.getUpdatedBy())
                .createdAt(ex.getCreatedAt())
                .updatedAt(ex.getUpdatedAt())
                .build();
    }

    private String mapModalityToLegacyKitType(String modality, int energyScore, boolean crisisDetected) {
        if (crisisDetected) return "grounding";
        if (modality == null) {
            if (energyScore >= 8) return "grounding";
            if (energyScore >= 4) return "breathing";
            return "quote";
        }
        return switch (modality.toUpperCase()) {
            case "GROUNDING" -> "grounding";
            case "BREATHING", "MUSCLE" -> "breathing";
            case "AFFIRMATION", "JOURNAL" -> "quote";
            default -> energyScore >= 8 ? "grounding" : (energyScore >= 4 ? "breathing" : "quote");
        };
    }

    private String buildTierLabel(int energyScore, boolean crisisDetected) {
        if (crisisDetected) return "Crisis Stabilization";
        if (energyScore >= 8) return "High Intensity (8–10)";
        if (energyScore >= 4) return "Moderate Intensity (4–7)";
        return "Low Intensity (1–3)";
    }

    private String buildRationale(CalmDownExercise chosen, int energyScore, boolean crisisDetected) {
        if (crisisDetected) {
            return "We noticed words suggesting heavy distress. Try this grounding step at your own pace, and consider reaching out to a campus counselor.";
        }
        if (chosen != null && chosen.getRationale() != null && !chosen.getRationale().isBlank()) {
            return chosen.getRationale();
        }
        if (energyScore >= 8) {
            return "High emotional intensity detected. Grounding with physical senses helps anchor attention in the present.";
        }
        if (energyScore >= 4) {
            return "A paced calming exercise can help ease physical tension and steady your breathing.";
        }
        return "A quiet reflective pause can help maintain emotional steadiness.";
    }

    private CalmDownPrescription.QuoteContent buildQuoteContentFromExercise(CalmDownExerciseDTO ex, String emotionTag) {
        String quote = "Take one manageable step today. You do not need to resolve everything at once.";
        String prompt = "What is one small step or quiet pause that would help right now?";

        if (ex != null && ex.getSteps() != null && !ex.getSteps().isEmpty()) {
            Map<String, Object> pick = ex.getSteps().get(new Random().nextInt(ex.getSteps().size()));
            if (pick.get("quote") != null) quote = pick.get("quote").toString();
            else if (pick.get("prompt") != null) quote = pick.get("prompt").toString();

            if (pick.get("prompt") != null) prompt = pick.get("prompt").toString();
        }

        return CalmDownPrescription.QuoteContent.builder()
                .quote(quote)
                .author(null)
                .reflectivePrompt(prompt)
                .followUpTip(getFollowUpTip(emotionTag))
                .build();
    }

    private CalmDownPrescription.BreathingContent buildBreathingContentFromExercise(CalmDownExerciseDTO ex, int energyScore) {
        int inhale = ex != null && ex.getInhaleSeconds() != null ? ex.getInhaleSeconds() : 4;
        int hold = ex != null && ex.getHoldSeconds() != null ? ex.getHoldSeconds() : (energyScore >= 7 ? 7 : 4);
        int exhale = ex != null && ex.getExhaleSeconds() != null ? ex.getExhaleSeconds() : (energyScore >= 7 ? 8 : 4);
        int holdAfter = ex != null && ex.getHoldAfterExhaleSeconds() != null ? ex.getHoldAfterExhaleSeconds() : (energyScore >= 7 ? 0 : 4);
        int cycles = ex != null && ex.getRecommendedCycles() != null ? ex.getRecommendedCycles() : 4;

        String name = ex != null && ex.getTitle() != null ? ex.getTitle() : "Slow Box Breathing";
        String desc = ex != null && ex.getSubtitle() != null ? ex.getSubtitle() : "Steady, unhurried breathing rhythm.";

        List<CalmDownPrescription.BreathingStep> steps = new ArrayList<>();
        int order = 1;
        steps.add(CalmDownPrescription.BreathingStep.builder()
                .order(order++).phase("inhale").durationSeconds(inhale)
                .instruction("Breathe in gently through your nose for " + inhale + " seconds.")
                .build());
        if (hold > 0) {
            steps.add(CalmDownPrescription.BreathingStep.builder()
                    .order(order++).phase("hold").durationSeconds(hold)
                    .instruction("Pause comfortably for " + hold + " seconds.")
                    .build());
        }
        steps.add(CalmDownPrescription.BreathingStep.builder()
                .order(order++).phase("exhale").durationSeconds(exhale)
                .instruction("Exhale slowly through your mouth for " + exhale + " seconds.")
                .build());
        if (holdAfter > 0) {
            steps.add(CalmDownPrescription.BreathingStep.builder()
                    .order(order).phase("holdAfterExhale").durationSeconds(holdAfter)
                    .instruction("Rest quietly for " + holdAfter + " seconds before the next cycle.")
                    .build());
        }

        int cycleDuration = inhale + hold + exhale + holdAfter;
        return CalmDownPrescription.BreathingContent.builder()
                .patternName(name)
                .description(desc)
                .inhaleSeconds(inhale)
                .holdSeconds(hold)
                .exhaleSeconds(exhale)
                .holdAfterExhaleSeconds(holdAfter)
                .recommendedCycles(cycles)
                .totalDurationSeconds(cycleDuration * cycles)
                .steps(steps)
                .build();
    }

    private CalmDownPrescription.GroundingContent buildGroundingContentFromExercise(CalmDownExerciseDTO ex) {
        List<CalmDownPrescription.GroundingStep> steps = new ArrayList<>();
        if (ex != null && "GROUNDING".equals(ex.getModality()) && ex.getSteps() != null && !ex.getSteps().isEmpty()) {
            int order = 1;
            for (Map<String, Object> s : ex.getSteps()) {
                int count = s.get("count") instanceof Number n ? n.intValue() : Math.max(1, 6 - order);
                String sense = s.get("sense") != null ? s.get("sense").toString().toLowerCase() : "sense";
                String desc = s.get("desc") != null ? s.get("desc").toString()
                        : (s.get("prompt") != null ? s.get("prompt").toString() : "");
                steps.add(CalmDownPrescription.GroundingStep.builder()
                        .order(order++)
                        .count(count)
                        .sense(sense)
                        .instruction(desc)
                        .placeholder("")
                        .build());
            }
        }

        if (steps.isEmpty()) {
            steps = List.of(
                    CalmDownPrescription.GroundingStep.builder().order(1).count(5).sense("see")
                            .instruction("Look around and name 5 things you can see right now.").placeholder("").build(),
                    CalmDownPrescription.GroundingStep.builder().order(2).count(4).sense("touch")
                            .instruction("Notice 4 physical surfaces you can feel.").placeholder("").build(),
                    CalmDownPrescription.GroundingStep.builder().order(3).count(3).sense("hear")
                            .instruction("Listen quietly and notice 3 sounds.").placeholder("").build(),
                    CalmDownPrescription.GroundingStep.builder().order(4).count(2).sense("smell")
                            .instruction("Notice 2 everyday scents around you.").placeholder("").build(),
                    CalmDownPrescription.GroundingStep.builder().order(5).count(1).sense("taste")
                            .instruction("Notice 1 neutral taste or take a sip of water.").placeholder("").build()
            );
        }

        return CalmDownPrescription.GroundingContent.builder()
                .techniqueName(ex != null && ex.getTitle() != null ? ex.getTitle() : "5-4-3-2-1 Sensory Grounding")
                .introduction(ex != null && ex.getSubtitle() != null ? ex.getSubtitle()
                        : "Engage your physical senses one step at a time.")
                .steps(steps)
                .completionMessage(ex != null && ex.getCompletionMessage() != null ? ex.getCompletionMessage()
                        : "You completed the grounding exercise. Support resources remain available below.")
                .build();
    }

    private List<CalmDownPrescription.Resource> buildResources(String kitType, boolean crisisDetected) {
        try {
            List<WellnessResource> dbResources;
            if ("grounding".equals(kitType) || crisisDetected) {
                dbResources = resourceLinkerService.getContextualResources(null, 9, true);
            } else if ("breathing".equals(kitType)) {
                dbResources = resourceLinkerService.getContextualResources(null, 6, false);
            } else {
                dbResources = resourceLinkerService.getContextualResources(null, 2, false);
            }

            if (dbResources != null && !dbResources.isEmpty()) {
                return dbResources.stream()
                        .limit(6)
                        .map(this::toKitResource)
                        .collect(Collectors.toList());
            }
        } catch (Exception e) {
            log.warn("Resource Linker unavailable for Calm-Down Kit, using fallback: {}", e.getMessage());
        }
        return buildFallbackResources(kitType, crisisDetected);
    }

    private CalmDownPrescription.Resource toKitResource(WellnessResource wr) {
        String type;
        String value = wr.getLink();
        if ("HOTLINE".equals(wr.getCategory()) || "CHAT_SERVICE".equals(wr.getCategory())) {
            type = "hotline";
            if (value != null && value.startsWith("tel:")) value = value.substring(4);
            else if (value != null && value.startsWith("sms:")) value = value.substring(4);
        } else if (value != null && value.startsWith("mailto:")) {
            type = "email";
            value = value.substring(7);
        } else {
            type = "link";
        }
        return CalmDownPrescription.Resource.builder()
                .type(type)
                .label(wr.getTitle())
                .value(value)
                .urgent(wr.isCrisisOnly())
                .build();
    }

    private List<CalmDownPrescription.Resource> buildFallbackResources(String kitType, boolean crisisDetected) {
        List<CalmDownPrescription.Resource> resources = new ArrayList<>();
        if ("grounding".equals(kitType) || crisisDetected) {
            resources.add(resource("hotline", "Emergency Services", "112", true));
            resources.add(resource("hotline", "USTP Crisis Hotline", "(088) 856-1738", true));
            resources.add(resource("email", "Campus Psychometrician", "psychometrician@ustp.edu.ph", true));
            resources.add(resource("hotline", "NCMH Crisis Hotline", "0917-899-8727", false));
        } else if ("breathing".equals(kitType)) {
            resources.add(resource("email", "Campus Psychometrician", "psychometrician@ustp.edu.ph", false));
        }
        return resources;
    }

    private String getFollowUpTip(String emotion) {
        if (emotion == null) return "Pause for a sip of water or a brief stretch if helpful.";
        return switch (emotion) {
            case "Sad" -> "One small comforting routine, such as a warm drink or quiet rest, can help.";
            case "Angry" -> "Unclenching your hands and shoulders or taking a brief walk can ease physical tension.";
            case "Anxious" -> "Focus only on the single next manageable task in front of you.";
            case "Lonely" -> "Sending a brief check-in message to someone you trust can restore connection.";
            case "Frustrated" -> "Stepping away from the task for five minutes can help reset your focus.";
            case "Relieved" -> "Notice what helped create this steadier moment so you can return to it later.";
            case "Happy" -> "Pause to appreciate what went well today.";
            default -> "Pause for a sip of water or a brief stretch if helpful.";
        };
    }

    private StudentCalmDownPreference getOrDefaultPreference(String username) {
        if (username == null || username.isBlank()) {
            return StudentCalmDownPreference.builder()
                    .username("")
                    .preferredPace("STANDARD")
                    .skipBreathHold(false)
                    .preferredModality("ANY")
                    .pinnedExerciseCodes("")
                    .build();
        }
        return preferenceRepository.findByUsername(username)
                .orElseGet(() -> StudentCalmDownPreference.builder()
                        .username(username)
                        .preferredPace("STANDARD")
                        .skipBreathHold(false)
                        .preferredModality("ANY")
                        .pinnedExerciseCodes("")
                        .build());
    }

    private String defaultIconForModality(String modality) {
        return switch (modality) {
            case "BREATHING" -> "fas fa-wind";
            case "GROUNDING" -> "fas fa-hand";
            case "MUSCLE" -> "fas fa-person";
            case "JOURNAL" -> "fas fa-pen";
            case "AFFIRMATION" -> "fas fa-compass";
            default -> "fas fa-spa";
        };
    }

    private String normalizeEmotionTags(String raw) {
        if (raw == null || raw.isBlank()) return "";
        return Arrays.stream(raw.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .distinct()
                .collect(Collectors.joining(","));
    }

    private Set<String> parseCsvSet(String csv) {
        if (csv == null || csv.isBlank()) return new LinkedHashSet<>();
        return Arrays.stream(csv.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    private Set<String> parseCsvSetLower(String csv) {
        if (csv == null || csv.isBlank()) return Set.of();
        return Arrays.stream(csv.split(","))
                .map(s -> s.trim().toLowerCase())
                .filter(s -> !s.isEmpty())
                .collect(Collectors.toSet());
    }

    private String slugify(String input) {
        if (input == null || input.isBlank()) return "exercise-" + System.currentTimeMillis();
        String slug = input.toLowerCase()
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-+|-+$", "");
        if (slug.isEmpty()) slug = "exercise-" + System.currentTimeMillis();
        return truncate(slug, 70);
    }

    private String truncate(String s, int maxLen) {
        if (s == null) return null;
        return s.length() <= maxLen ? s : s.substring(0, maxLen);
    }

    private String toJson(Object value) {
        StringBuilder sb = new StringBuilder();
        writeJsonValue(sb, value);
        return sb.toString();
    }

    private void writeJsonValue(StringBuilder sb, Object val) {
        if (val == null) {
            sb.append("null");
        } else if (val instanceof Boolean || val instanceof Number) {
            sb.append(val);
        } else if (val instanceof CharSequence cs) {
            sb.append('"');
            for (int i = 0; i < cs.length(); i++) {
                char c = cs.charAt(i);
                switch (c) {
                    case '"' -> sb.append("\\\"");
                    case '\\' -> sb.append("\\\\");
                    case '\b' -> sb.append("\\b");
                    case '\f' -> sb.append("\\f");
                    case '\n' -> sb.append("\\n");
                    case '\r' -> sb.append("\\r");
                    case '\t' -> sb.append("\\t");
                    default -> {
                        if (c < 0x20) {
                            sb.append(String.format("\\u%04x", (int) c));
                        } else {
                            sb.append(c);
                        }
                    }
                }
            }
            sb.append('"');
        } else if (val instanceof Map<?, ?> map) {
            sb.append('{');
            boolean first = true;
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                if (entry.getKey() == null) continue;
                if (!first) sb.append(',');
                first = false;
                writeJsonValue(sb, entry.getKey().toString());
                sb.append(':');
                writeJsonValue(sb, entry.getValue());
            }
            sb.append('}');
        } else if (val instanceof Iterable<?> iter) {
            sb.append('[');
            boolean first = true;
            for (Object elem : iter) {
                if (!first) sb.append(',');
                first = false;
                writeJsonValue(sb, elem);
            }
            sb.append(']');
        } else {
            writeJsonValue(sb, val.toString());
        }
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> parseStepsJson(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            Object parsed = new MiniJsonParser(json).parse();
            if (parsed instanceof List<?> list) {
                List<Map<String, Object>> out = new ArrayList<>();
                for (Object item : list) {
                    if (item instanceof Map<?, ?> m) {
                        out.add((Map<String, Object>) m);
                    }
                }
                return out;
            }
            return List.of();
        } catch (Exception e) {
            log.warn("Failed to parse Calm-Down steps JSON: {}", e.getMessage());
            return List.of();
        }
    }

    private static final class MiniJsonParser {
        private final String s;
        private int pos;

        MiniJsonParser(String s) {
            this.s = s;
        }

        Object parse() {
            skipWs();
            return parseValue();
        }

        private Object parseValue() {
            skipWs();
            if (pos >= s.length()) return null;
            char c = s.charAt(pos);
            return switch (c) {
                case '{' -> parseObject();
                case '[' -> parseArray();
                case '"' -> parseString();
                case 't', 'f' -> parseBoolean();
                case 'n' -> parseNull();
                default -> parseNumber();
            };
        }

        private Map<String, Object> parseObject() {
            Map<String, Object> map = new LinkedHashMap<>();
            pos++; // '{'
            skipWs();
            if (pos < s.length() && s.charAt(pos) == '}') {
                pos++;
                return map;
            }
            while (pos < s.length()) {
                skipWs();
                String key = parseString();
                skipWs();
                if (pos < s.length() && s.charAt(pos) == ':') pos++;
                Object val = parseValue();
                map.put(key, val);
                skipWs();
                if (pos < s.length() && s.charAt(pos) == ',') {
                    pos++;
                } else if (pos < s.length() && s.charAt(pos) == '}') {
                    pos++;
                    break;
                } else {
                    break;
                }
            }
            return map;
        }

        private List<Object> parseArray() {
            List<Object> list = new ArrayList<>();
            pos++; // '['
            skipWs();
            if (pos < s.length() && s.charAt(pos) == ']') {
                pos++;
                return list;
            }
            while (pos < s.length()) {
                list.add(parseValue());
                skipWs();
                if (pos < s.length() && s.charAt(pos) == ',') {
                    pos++;
                } else if (pos < s.length() && s.charAt(pos) == ']') {
                    pos++;
                    break;
                } else {
                    break;
                }
            }
            return list;
        }

        private String parseString() {
            if (pos >= s.length() || s.charAt(pos) != '"') return "";
            pos++;
            StringBuilder sb = new StringBuilder();
            while (pos < s.length()) {
                char c = s.charAt(pos++);
                if (c == '"') break;
                if (c == '\\' && pos < s.length()) {
                    char esc = s.charAt(pos++);
                    switch (esc) {
                        case '"', '\\', '/' -> sb.append(esc);
                        case 'b' -> sb.append('\b');
                        case 'f' -> sb.append('\f');
                        case 'n' -> sb.append('\n');
                        case 'r' -> sb.append('\r');
                        case 't' -> sb.append('\t');
                        case 'u' -> {
                            if (pos + 4 <= s.length()) {
                                sb.append((char) Integer.parseInt(s.substring(pos, pos + 4), 16));
                                pos += 4;
                            }
                        }
                        default -> sb.append(esc);
                    }
                } else {
                    sb.append(c);
                }
            }
            return sb.toString();
        }

        private Boolean parseBoolean() {
            if (s.startsWith("true", pos)) {
                pos += 4;
                return Boolean.TRUE;
            }
            if (s.startsWith("false", pos)) {
                pos += 5;
                return Boolean.FALSE;
            }
            throw new IllegalArgumentException("Invalid boolean");
        }

        private Object parseNull() {
            if (s.startsWith("null", pos)) {
                pos += 4;
                return null;
            }
            throw new IllegalArgumentException("Invalid null");
        }

        private Number parseNumber() {
            int start = pos;
            while (pos < s.length()) {
                char c = s.charAt(pos);
                if ((c >= '0' && c <= '9') || c == '-' || c == '+' || c == '.' || c == 'e' || c == 'E') {
                    pos++;
                } else {
                    break;
                }
            }
            String num = s.substring(start, pos);
            if (num.contains(".") || num.contains("e") || num.contains("E")) {
                return Double.parseDouble(num);
            }
            long l = Long.parseLong(num);
            if (l >= Integer.MIN_VALUE && l <= Integer.MAX_VALUE) {
                return (int) l;
            }
            return l;
        }

        private void skipWs() {
            while (pos < s.length() && Character.isWhitespace(s.charAt(pos))) {
                pos++;
            }
        }
    }

    private CalmDownPrescription.Resource resource(String type, String label, String value, boolean urgent) {
        return CalmDownPrescription.Resource.builder()
                .type(type).label(label).value(value).urgent(urgent).build();
    }

    private double roundTwo(double val) {
        return Math.round(val * 100.0) / 100.0;
    }
}
