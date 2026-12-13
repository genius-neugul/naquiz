package geniusneugul.project.core.game.twentyquestions.implement;

import geniusneugul.project.core.game.twentyquestions.domain.ClueBoard;

/**
 * 새 차례가 시작됐다. passedParticipantId는 정답 힌트를 시간 안에 열지 않아 차례를 넘긴 참가자다(그 외에는 null).
 * 방 락 안에서 만든 스냅샷이다.
 */
public record TurnStart(
        Long roomId,
        Long gameId,
        int roundNo,
        int turnNo,
        Long participantId,
        Long passedParticipantId
) {

    static TurnStart of(ClueBoard board) {
        return of(board, null);
    }

    static TurnStart of(ClueBoard board, Long passedParticipantId) {
        return new TurnStart(board.getRoomId(), board.getGameId(), board.getRoundNo(), board.getTurnNo(),
                board.getTurnHolderId(), passedParticipantId);
    }
}
