package geniusneugul.project.core.game.twentyquestions.implement;

import geniusneugul.project.core.game.common.domain.AnswerHintPriority;
import java.time.LocalDateTime;

/**
 * 스무고개에서 정답 힌트를 열었다. participantId는 연 차례 참가자이고 라운드 시작 때 자동으로 연 기본 힌트면 null이다.
 * nextPriority는 다음에 열 수 있는 우선순위(없으면 null), nextTurn은 이어서 시작한 차례(없으면 null)다. 방 락 안에서 만든 스냅샷이다.
 */
public record AnswerHintOpen(
        Long roomId,
        Long gameId,
        int roundNo,
        AnswerHintPriority priority,
        String content,
        AnswerHintPriority nextPriority,
        Long participantId,
        LocalDateTime revealedAt,
        TurnStart nextTurn
) {
}
