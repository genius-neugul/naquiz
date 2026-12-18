package geniusneugul.project.core.common.exception;

import lombok.Getter;
import org.springframework.http.HttpStatus;

/**
 * 프로젝트의 모든 에러 코드. 형식은 {DOMAIN}_{REASON}이고 도메인별로 모아 적는다(docs/EXCEPTION.md).
 */
@Getter
public enum ErrorCode {

    // common
    COMMON_INVALID_REQUEST(HttpStatus.BAD_REQUEST, "요청 값이 올바르지 않습니다."),
    COMMON_INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "일시적인 오류가 발생했습니다."),

    // room
    ROOM_INVALID_INVITE_CODE(HttpStatus.BAD_REQUEST, "초대 코드는 숫자·영문 6자리입니다."),
    ROOM_ALREADY_JOINED(HttpStatus.CONFLICT, "이미 다른 방에 들어가 있습니다."),
    ROOM_INVITE_CODE_EXHAUSTED(HttpStatus.SERVICE_UNAVAILABLE, "초대 코드를 만들지 못했습니다. 잠시 후 다시 시도해 주세요."),
    ROOM_NOT_FOUND(HttpStatus.NOT_FOUND, "방을 찾을 수 없습니다. 초대 코드를 확인해 주세요."),
    ROOM_FULL(HttpStatus.CONFLICT, "방 인원이 가득 찼습니다."),
    ROOM_ALREADY_PLAYING(HttpStatus.CONFLICT, "게임이 진행 중인 방에는 들어갈 수 없습니다."),
    ROOM_NOT_JOINED(HttpStatus.CONFLICT, "방에 들어가 있지 않습니다."),

    // room - 불변식 위반. 응답에는 쓰지 않고 IllegalStateException 메시지로만 쓴다(docs/EXCEPTION.md 「불변식 위반」)
    ROOM_ID_ALREADY_ASSIGNED(HttpStatus.INTERNAL_SERVER_ERROR, "방 ID는 한 번만 부여합니다."),
    ROOM_PARTICIPANT_ID_ALREADY_ASSIGNED(HttpStatus.INTERNAL_SERVER_ERROR, "참가자 ID는 한 번만 부여합니다."),
    ROOM_PARTICIPANT_NOT_FOUND(HttpStatus.INTERNAL_SERVER_ERROR, "방에 없는 참가자입니다."),
    ROOM_HOST_NOT_FOUND(HttpStatus.INTERNAL_SERVER_ERROR, "방장이 없는 방입니다."),
    ROOM_INVITE_CODE_DUPLICATED(HttpStatus.INTERNAL_SERVER_ERROR, "이미 쓰고 있는 초대 코드입니다."),

    // game
    GAME_INVALID_TYPE(HttpStatus.BAD_REQUEST, "게임 종류가 올바르지 않습니다."),
    GAME_NOT_HOST(HttpStatus.FORBIDDEN, "방장만 게임을 시작할 수 있습니다."),
    GAME_ALREADY_PLAYING(HttpStatus.CONFLICT, "이미 게임이 진행 중입니다."),
    GAME_INVALID_TARGET_SCORE(HttpStatus.BAD_REQUEST, "목표 점수는 1~50점입니다."),
    GAME_QUESTION_NOT_FOUND(HttpStatus.CONFLICT, "출제할 문제가 없습니다."),
    GAME_NO_MORE_ANSWER_HINT(HttpStatus.CONFLICT, "더 공개할 정답 힌트가 없습니다."),
    GAME_INVALID_CLUE_TYPE(HttpStatus.BAD_REQUEST, "단서 종류가 올바르지 않습니다."),
    GAME_NOT_YOUR_TURN(HttpStatus.FORBIDDEN, "단서를 열 차례가 아닙니다."),
    GAME_CLUE_ALREADY_REVEALED(HttpStatus.CONFLICT, "이미 열린 단서입니다."),
    GAME_ANSWER_HINT_NOT_OPEN(HttpStatus.CONFLICT, "모든 단서가 열린 뒤에 정답 힌트를 열 수 있습니다."),

    // game - 불변식 위반. 응답에는 쓰지 않고 IllegalStateException·IllegalArgumentException 메시지로만 쓴다(docs/EXCEPTION.md 「불변식 위반」)
    GAME_ROUND_NOT_FOUND(HttpStatus.INTERNAL_SERVER_ERROR, "라운드가 없습니다."),
    GAME_NOT_FOUND(HttpStatus.INTERNAL_SERVER_ERROR, "게임이 없습니다."),
    GAME_ANSWER_HINT_REVEALER_DUPLICATED(HttpStatus.INTERNAL_SERVER_ERROR, "한 정답 힌트 우선순위에 공개 클래스가 여러 개입니다."),
    GAME_ANSWER_HINT_REVEALER_MISSING(HttpStatus.INTERNAL_SERVER_ERROR, "공개 클래스가 없는 정답 힌트 우선순위가 있습니다."),

    // vote
    VOTE_INVALID_TYPE(HttpStatus.BAD_REQUEST, "투표 종류가 올바르지 않습니다."),
    VOTE_ROUND_NOT_IN_PROGRESS(HttpStatus.CONFLICT, "진행 중인 라운드가 없습니다."),
    VOTE_UNSUPPORTED_TYPE(HttpStatus.BAD_REQUEST, "아직 열 수 없는 투표 종류입니다."),
    VOTE_INVALID_TARGET(HttpStatus.BAD_REQUEST, "투표 대상이 올바르지 않습니다."),

    // question - 불변식 위반
    QUESTION_NOT_FOUND(HttpStatus.INTERNAL_SERVER_ERROR, "문제가 없습니다."),

    // movie - 불변식 위반
    MOVIE_NOT_FOUND(HttpStatus.INTERNAL_SERVER_ERROR, "영화가 없습니다.");

    private final HttpStatus status;
    private final String message;

    ErrorCode(HttpStatus status, String message) {
        this.status = status;
        this.message = message;
    }
}
