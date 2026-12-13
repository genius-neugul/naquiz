package geniusneugul.project.core.game.twentyquestions.service;

import geniusneugul.project.core.game.twentyquestions.implement.TurnStart;

/**
 * 새 차례가 시작됐다. passedParticipantId는 정답 힌트를 시간 안에 열지 않아 차례를 넘긴 참가자다(그 외에는 null).
 */
public record TurnStartResult(
        Long roomId,
        Long gameId,
        int roundNo,
        int turnNo,
        Long participantId,
        Long passedParticipantId
) {

    static TurnStartResult from(TurnStart start) {
        return new TurnStartResult(start.roomId(), start.gameId(), start.roundNo(), start.turnNo(),
                start.participantId(), start.passedParticipantId());
    }
}
