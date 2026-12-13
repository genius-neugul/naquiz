package geniusneugul.project.core.game.twentyquestions.service;

import geniusneugul.project.core.game.twentyquestions.implement.AnswerHintOpen;
import java.time.LocalDateTime;

/**
 * 스무고개에서 정답 힌트를 열었다. participantId는 연 차례 참가자(기본 힌트면 null), nextPriority는 다음에 열 수 있는
 * 우선순위(없으면 null), nextTurn은 이어서 시작한 차례(없으면 null)다.
 */
public record AnswerHintOpenResult(
        Long roomId,
        Long gameId,
        int roundNo,
        String priority,
        String content,
        String nextPriority,
        Long participantId,
        LocalDateTime revealedAt,
        TurnStartResult nextTurn
) {

    static AnswerHintOpenResult from(AnswerHintOpen open) {
        return new AnswerHintOpenResult(open.roomId(), open.gameId(), open.roundNo(), open.priority().name(),
                open.content(), open.nextPriority() == null ? null : open.nextPriority().name(), open.participantId(),
                open.revealedAt(), open.nextTurn() == null ? null : TurnStartResult.from(open.nextTurn()));
    }
}
