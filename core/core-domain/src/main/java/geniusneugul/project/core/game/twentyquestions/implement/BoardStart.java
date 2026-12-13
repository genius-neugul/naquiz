package geniusneugul.project.core.game.twentyquestions.implement;

/**
 * 스무고개 라운드를 열었다. 기본 정답 힌트를 공개하고 첫 차례를 줬다. 차례를 줄 참가자가 없으면 firstTurn은 null이다.
 */
public record BoardStart(AnswerHintOpen baseHint, TurnStart firstTurn) {
}
