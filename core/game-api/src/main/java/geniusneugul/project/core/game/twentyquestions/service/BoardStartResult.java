package geniusneugul.project.core.game.twentyquestions.service;

import geniusneugul.project.core.game.twentyquestions.implement.BoardStart;

/**
 * 스무고개 라운드를 열었다. 기본 정답 힌트와 첫 차례다. 차례를 줄 참가자가 없으면 firstTurn은 null이다.
 */
public record BoardStartResult(AnswerHintOpenResult baseHint, TurnStartResult firstTurn) {

    static BoardStartResult from(BoardStart start) {
        return new BoardStartResult(start.baseHint() == null ? null : AnswerHintOpenResult.from(start.baseHint()),
                start.firstTurn() == null ? null : TurnStartResult.from(start.firstTurn()));
    }
}
