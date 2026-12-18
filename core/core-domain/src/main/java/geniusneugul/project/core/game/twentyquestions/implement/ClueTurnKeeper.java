package geniusneugul.project.core.game.twentyquestions.implement;

import geniusneugul.project.core.game.common.implement.AnswerHintReveal;
import geniusneugul.project.core.game.common.implement.AnswerHintRevealer;
import geniusneugul.project.core.game.common.implement.RoundInPlayChecker;
import geniusneugul.project.core.game.twentyquestions.domain.ClueBoard;
import geniusneugul.project.core.game.twentyquestions.domain.ClueContents;
import geniusneugul.project.core.game.twentyquestions.domain.ClueType;
import geniusneugul.project.core.game.twentyquestions.infra.ClueBoardRepository;
import geniusneugul.project.core.room.implement.RoomLock;
import geniusneugul.project.core.room.implement.RoomMember;
import geniusneugul.project.core.room.implement.RoomMemberReader;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ThreadLocalRandom;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * 영화 스무고개 라운드의 차례를 돌리고, 고른 단서를 잠시 뒤 연다. 모든 단서가 열린 뒤에는 차례 참가자가 정답 힌트를 연다.
 * 정답이 나오거나 라운드가 바뀐 뒤 늦게 도착한 요청·차례 마감 타이머가 끝난 라운드를 건드리지 않도록,
 * 라운드가 진행 중인지 확인과 변경을 방 락 안에서 한 번에 한다. 정답 힌트 공개 상태는 AnswerHintRevealer가 같은 방 락으로 다룬다.
 */
@Component
@RequiredArgsConstructor
public class ClueTurnKeeper {

    private final RoomLock roomLock;
    private final RoomMemberReader roomMemberReader;
    private final RoundInPlayChecker roundInPlayChecker;
    private final ClueBoardRepository clueBoardRepository;
    private final AnswerHintRevealer answerHintRevealer;
    private final Clock clock;

    /**
     * 기본 정답 힌트를 열고, 참가자 순서를 무작위로 정해 첫 차례를 준다. 라운드가 이미 끝났으면 비어 있다.
     * answer는 정답 힌트를 만들 기준 문자열(문제의 answer)이다.
     */
    public Optional<BoardStart> startBoard(Long roomId, Long gameId, int roundNo, ClueContents contents, String answer) {
        return roomLock.withLock(roomId, () -> {
            if (!roundInPlayChecker.isPlaying(roomId, gameId, roundNo)) {
                return Optional.empty();
            }
            AnswerHintOpen baseHint = answerHintRevealer.start(roomId, gameId, roundNo, answer)
                    .map(reveal -> answerHintOpen(roomId, gameId, roundNo, reveal, null, null))
                    .orElse(null);
            List<Long> participantIds = roomMemberReader.readParticipantIds(roomId);
            List<Long> turnOrder = new ArrayList<>(participantIds);
            Collections.shuffle(turnOrder, ThreadLocalRandom.current());
            ClueBoard board = new ClueBoard(roomId, gameId, roundNo, turnOrder, contents);
            clueBoardRepository.save(board);
            TurnStart firstTurn = board.nextTurn(participantIds, false).map(holder -> TurnStart.of(board)).orElse(null);
            return Optional.of(new BoardStart(baseHint, firstTurn));
        });
    }

    /**
     * 차례 참가자가 단서를 고른다. 진행 중인 스무고개 라운드가 없으면(정답 직후 늦게 누른 경우 등) 비어 있다.
     * 차례가 아니거나(고른 뒤 공개 전 포함) 이미 열린 단서면 예외다.
     */
    public Optional<ClueSelect> select(String participantToken, ClueType clueType) {
        RoomMember member = roomMemberReader.read(participantToken);
        Long roomId = member.roomId();
        return roomLock.withLock(roomId, () -> clueBoardRepository.findByRoomId(roomId)
                .filter(board -> roundInPlayChecker.isPlaying(roomId, board.getGameId(), board.getRoundNo()))
                .map(board -> {
                    board.select(member.participantId(), clueType);
                    return ClueSelect.of(board, false, LocalDateTime.now(clock));
                }));
    }

    /**
     * 고른 단서를 공개하고 다음 차례를 준다. 고른 사이 정답이 나왔거나 라운드가 바뀌었으면 공개하지 않고 비어 있다.
     * 고른 참가자가 나갔어도 공개한다. 마지막 단서였으면 열 정답 힌트가 남았을 때만 차례가 이어진다.
     */
    public Optional<ClueReveal> revealSelected(Long roomId, Long gameId, int roundNo) {
        return roomLock.withLock(roomId, () -> clueBoardRepository.findByRoomId(roomId)
                .filter(board -> board.isFor(gameId, roundNo))
                .filter(board -> roundInPlayChecker.isPlaying(roomId, gameId, roundNo))
                .flatMap(board -> {
                    Long participantId = board.getSelectedById();
                    return board.revealSelected().map(shown -> {
                        TurnStart nextTurn = nextTurn(board, null);
                        return ClueReveal.of(board, shown, participantId, LocalDateTime.now(clock), nextTurn);
                    });
                }));
    }

    /**
     * 모든 단서가 열린 뒤 차례 참가자가 다음 우선순위 정답 힌트를 열고, 열 힌트가 남았으면 다음 차례를 준다.
     * 진행 중인 스무고개 라운드가 없으면 비어 있다. 차례가 아니거나 단서가 남았으면 예외다.
     */
    public Optional<AnswerHintOpen> openAnswerHint(String participantToken) {
        RoomMember member = roomMemberReader.read(participantToken);
        Long roomId = member.roomId();
        return roomLock.withLock(roomId, () -> clueBoardRepository.findByRoomId(roomId)
                .filter(board -> roundInPlayChecker.isPlaying(roomId, board.getGameId(), board.getRoundNo()))
                .flatMap(board -> {
                    board.openAnswerHint(member.participantId());
                    return answerHintRevealer.revealNext(roomId, board.getGameId(), board.getRoundNo())
                            .map(reveal -> answerHintOpen(roomId, board.getGameId(), board.getRoundNo(), reveal,
                                    member.participantId(), nextTurn(board, null)));
                }));
    }

    /**
     * 차례 참가자가 시간 안에 고르지 않아 남은 단서 중 하나를 무작위로 대신 고른다. 공개는 직접 고를 때와 같다.
     * 그 차례가 이미 지나갔거나(직접 골랐거나) 라운드가 끝났거나 모든 단서가 열렸으면(정답 힌트 차례) 비어 있다.
     */
    public Optional<ClueSelect> selectOnTimeout(Long roomId, Long gameId, int roundNo, int turnNo) {
        return roomLock.withLock(roomId, () -> clueBoardRepository.findByRoomId(roomId)
                .filter(board -> board.isFor(gameId, roundNo) && board.isCurrentTurn(turnNo) && !board.allRevealed())
                .filter(board -> roundInPlayChecker.isPlaying(roomId, gameId, roundNo))
                .map(board -> {
                    board.selectAtRandom(ThreadLocalRandom.current());
                    return ClueSelect.of(board, true, LocalDateTime.now(clock));
                }));
    }

    /**
     * 정답 힌트 차례 참가자가 시간 안에 열지 않아 다음 차례로 넘긴다. 단서가 남은 차례(무작위로 대신 고른다)거나
     * 그 차례가 이미 지나갔거나 라운드가 끝났으면 비어 있다.
     */
    public Optional<TurnStart> passOnTimeout(Long roomId, Long gameId, int roundNo, int turnNo) {
        return roomLock.withLock(roomId, () -> clueBoardRepository.findByRoomId(roomId)
                .filter(board -> board.isFor(gameId, roundNo) && board.isCurrentTurn(turnNo) && board.allRevealed())
                .filter(board -> roundInPlayChecker.isPlaying(roomId, gameId, roundNo))
                .flatMap(board -> Optional.ofNullable(nextTurn(board, board.getTurnHolderId()))));
    }

    /** 차례 참가자가 나갔으면 바로 다음 차례를 준다. 차례가 아니었거나 라운드가 끝났으면 비어 있다 */
    public Optional<TurnStart> participantLeft(Long roomId, Long participantId) {
        return roomLock.withLock(roomId, () -> clueBoardRepository.findByRoomId(roomId)
                .filter(board -> board.isTurnHolder(participantId))
                .filter(board -> roundInPlayChecker.isPlaying(roomId, board.getGameId(), board.getRoundNo()))
                .flatMap(board -> Optional.ofNullable(nextTurn(board, null))));
    }

    /**
     * 게임이 끝났거나 방이 닫혀 더 진행할 일이 없다. 지우기만 하므로 락을 잡지 않는다.
     * 닫힌 방의 락을 다시 만들지 않기 위해서다. 지운 뒤 도착한 요청은 보드가 없어 아무것도 하지 않는다.
     */
    public void clear(Long roomId) {
        clueBoardRepository.deleteByRoomId(roomId);
        answerHintRevealer.clear(roomId);
    }

    // 방 락 안에서 부른다. 다음 차례가 없으면 null이다.
    private TurnStart nextTurn(ClueBoard board, Long passedParticipantId) {
        boolean answerHintLeft = answerHintRevealer
                .peekNext(board.getRoomId(), board.getGameId(), board.getRoundNo())
                .isPresent();
        return board.nextTurn(roomMemberReader.readParticipantIds(board.getRoomId()), answerHintLeft)
                .map(holder -> TurnStart.of(board, passedParticipantId))
                .orElse(null);
    }

    private AnswerHintOpen answerHintOpen(Long roomId, Long gameId, int roundNo, AnswerHintReveal reveal,
            Long participantId, TurnStart nextTurn) {
        return new AnswerHintOpen(roomId, gameId, roundNo, reveal.priority(), reveal.content(),
                answerHintRevealer.peekNext(roomId, gameId, roundNo).orElse(null), participantId,
                LocalDateTime.now(clock), nextTurn);
    }
}
