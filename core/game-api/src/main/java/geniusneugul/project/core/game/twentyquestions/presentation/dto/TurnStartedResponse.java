package geniusneugul.project.core.game.twentyquestions.presentation.dto;

import geniusneugul.project.core.game.twentyquestions.service.TurnStartResult;
import java.time.LocalDateTime;

/**
 * 방 토픽으로 나가는 차례 시작 이벤트. deadline까지 단서를 고르지 않으면 서버가 남은 단서 중 하나를 무작위로 고르고,
 * 모든 단서가 열린 뒤라면 정답 힌트를 열지 않은 것으로 보고 다음 차례로 넘긴다.
 * passedParticipantId는 정답 힌트를 시간 안에 열지 않아 차례를 넘긴 참가자다(그 외에는 null).
 */
public record TurnStartedResponse(
        String type,
        Long gameId,
        int roundNo,
        Long participantId,
        LocalDateTime deadline,
        Long passedParticipantId
) {

    private static final String TYPE = "TURN_STARTED";

    public static TurnStartedResponse of(TurnStartResult result, LocalDateTime deadline) {
        return new TurnStartedResponse(TYPE, result.gameId(), result.roundNo(), result.participantId(), deadline,
                result.passedParticipantId());
    }
}
