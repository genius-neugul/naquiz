package geniusneugul.project.core.game.twentyquestions.presentation.dto;

import geniusneugul.project.core.game.twentyquestions.service.AnswerHintOpenResult;
import java.time.LocalDateTime;

/**
 * 방 토픽으로 나가는 스무고개 정답 힌트 공개 이벤트. revealedById는 연 차례 참가자이고 라운드 시작 때 자동으로 연 기본 힌트면 null이다.
 * nextPriority는 다음에 열 수 있는 우선순위이고 더 열 힌트가 없으면 null이다.
 */
public record AnswerHintRevealedResponse(
        String type,
        Long gameId,
        int roundNo,
        String priority,
        String content,
        String nextPriority,
        Long revealedById,
        LocalDateTime revealedAt
) {

    private static final String TYPE = "ANSWER_HINT_REVEALED";

    public static AnswerHintRevealedResponse from(AnswerHintOpenResult result) {
        return new AnswerHintRevealedResponse(TYPE, result.gameId(), result.roundNo(), result.priority(),
                result.content(), result.nextPriority(), result.participantId(), result.revealedAt());
    }
}
