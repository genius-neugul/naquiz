**API Convention**

## **목표**

이 문서는 백엔드가 제공하는 HTTP API와 실시간 메시지(STOMP)의 **요청/응답 규격**을 기록한다. 프론트엔드 연동, 신규 입사자 온보딩, API 변경 리뷰의 기준 문서로 사용한다.


API는 `core/docs/ARCHITECTURE.md`의 레이어 규칙을 따른다. 요청/응답 DTO는 presentation 레이어에서만 정의하고, service는 command/result 모델로 소통한다. 에러 응답 형식은 `core/docs/EXCEPTION.md`를 따른다. 도메인 모델이 JPA 엔티티를 겸하므로, 엔티티가 응답으로 새어 나가는 것을 레이어 규칙이 막아 주지 않는다. 아래 공통 규칙으로 명시적으로 금지한다.

## **공통 규칙**

- 기본 경로 접두사는 `/api`다.
- 요청/응답 본문은 모두 `application/json`이다.
- 성공 응답의 HTTP 상태 코드는 유스케이스 의미에 맞춘다. 리소스 생성은 `201 Created`, 조회는 `200 OK`를 사용한다.
- 요청 형식 검증 실패는 `400 Bad Request`와 **`COMMON_INVALID_REQUEST`** 코드로 내려간다. 필드별 상세는 `errors` 배열에 담긴다.
- 비즈니스 규칙 위반은 공통 `ErrorCode`에 정의된 상태 코드와 코드로 내려간다.
- 인증은 없다. 참가자는 비회원 게스트이며, 실시간 메시지에서는 연결 단위로 참가자를 식별한다(「실시간 메시지(STOMP) 규격」). HTTP 요청에서 참가자를 식별하는 방식은 아직 없다.
- 도메인 모델을 응답 본문으로 직접 직렬화하지 않는다. presentation은 service가 반환한 result 모델만 응답 DTO로 변환한다.
- service의 result 모델에도 도메인 모델을 담지 않는다. 필요한 값만 옮긴 record로 만든다.
- 요청 본문을 도메인 모델에 바인딩하지 않는다. 요청 DTO → command로만 들어온다.

## **API 버저닝**

경로에 버전 세그먼트를 두지 않는다. 접두사는 `/api`뿐이고 `/api/v1` 같은 형태를 쓰지 않는다. 호환이 깨지는 변경이 필요해지면 그때 방침을 정한다.

## **페이징·정렬 규격**

목록 조회는 페이징을 쓴다. 배열을 그대로 반환하지 않는다. (개수가 구조적으로 작은 목록 — 한 리뷰 요청의 리뷰어 목록 등 — 은 예외로 배열을 반환할 수 있다)

**요청 파라미터**

| 파라미터 | 기본값 | 규칙 |
| --- | --- | --- |
| `page` | `0` | **0-base**. 음수는 `400` |
| `size` | `20` | 최대 `100`. 초과·0 이하는 `400` |
| `sort` | 엔드포인트별 지정 | `필드,방향` 형식(예: `occurrenceCount,desc`). **엔드포인트가 허용하는 필드 화이트리스트 밖이면 `400`** — 임의 필드 정렬을 허용하면 인덱스 없는 컬럼으로 전체 스캔이 난다 |

**응답 본문**

```json
{
  "content": [],
  "page": 0,
  "size": 20,
  "totalElements": 0,
  "totalPages": 0
}
```

- 키 이름은 위 5개로 고정한다. Spring Data `Page`의 직렬화 형태(`pageable`, `first`, `last`, `numberOfElements` 등)를 그대로 내보내지 않는다 — 버전에 따라 필드가 바뀌고 클라이언트가 그것에 의존하게 된다.
- **service는 Spring `Page`를 반환하지 않는다.** infra 타입이 상위 레이어로 새는 것이다. `common/service/PageResult`로 옮겨 반환하고, presentation이 `common/presentation/PageResponse`로 변환한다.

## **에러 응답 형식**

모든 에러는 다음 형식을 사용한다. (상세 규칙은 `core/docs/EXCEPTION.md` 참고)

```json
{
  "code": "COMMON_RESOURCE_NOT_FOUND",
  "message": "요청한 리소스를 찾을 수 없습니다."
}
```

검증 실패는 `errors` 배열이 붙는다. 비어 있으면 직렬화에서 빠진다.

```json
{
  "code": "COMMON_INVALID_REQUEST",
  "message": "요청 값이 올바르지 않습니다.",
  "errors": [{ "field": "title", "message": "must not be blank" }]
}
```

## **실시간 메시지(STOMP) 규격**

방·게임 진행은 STOMP over WebSocket으로 주고받는다. 본문은 모두 JSON이다.

**연결과 참가자 식별**

- 엔드포인트는 `/ws`다(순수 WebSocket, SockJS 없음).
- 서버는 연결마다 새 Principal을 붙이고, 그 이름을 참가자 토큰으로 쓴다. 클라이언트는 토큰을 보내지 않는다. 연결이 끊기면 참가자는 퇴장한다(`docs/DOMAIN.md` 참가자).
- 한 연결은 한 방에만 들어갈 수 있다.
- 한 연결이 보낸 메시지는 보낸 순서대로 처리한다.
- 한 연결로 가는 메시지는 서버가 보낸 순서대로 도착한다. 한 참가자가 연달아 보낸 채팅은 모두에게 보낸 순서대로 보인다.

**destination**

| 방향 | destination | 본문 | 설명 |
| --- | --- | --- | --- |
| SEND | `/app/rooms/create` | `{ "nickname": "방장" }` | 방을 만들고 초대 코드를 발급한다. 닉네임은 앞뒤 공백을 빼고 1~10자 |
| SEND | `/app/rooms/join` | `{ "inviteCode": "A1B2C3", "nickname": "감자" }` | 초대 코드로 방에 들어간다. 초대 코드는 앞뒤 공백을 빼고 대문자로 바꿔 받는다. 닉네임 규칙은 방 만들기와 같고, 같은 방에서 겹쳐도 된다 |
| SEND | `/app/rooms/leave` | 없음 | 방을 나간다. 들어간 방이 없으면 무시한다 |
| SEND | `/app/rooms/chat` | `{ "text": "안녕하세요" }` | 들어가 있는 방에 채팅을 보낸다. 앞뒤 공백을 빼고 1~100자. 라운드 진행 중이면 정답 제출을 겸한다(「게임」) |
| SEND | `/app/games/start` | `{ "gameType": "MOVIE_STILL_CUT", "targetScore": 5 }` | 방장이 게임을 시작한다. `gameType`은 `SONG`, `MOVIE_TWENTY_QUESTIONS`, `MOVIE_STILL_CUT`, `targetScore`는 1~50. 혼자 있어도 시작할 수 있다 |
| SEND | `/app/games/clues/reveal` | `{ "clueType": "DIRECTOR" }` | 영화 스무고개에서 차례 참가자가 단서 하나를 고른다. 3초 뒤 공개된다. `clueType`은 `AUDIENCE`, `RELEASE_DATE`, `DIRECTOR`, `CAST`, `SYNOPSIS`, `GENRE`, `NATION`, `RATING` |
| SEND | `/app/games/answer-hints/reveal` | 없음 | 영화 스무고개에서 모든 단서가 열린 뒤 차례 참가자가 다음 우선순위 정답 힌트를 연다 |
| SEND | `/app/votes/open` | `{ "voteType": "SKIP" }` | 투표를 연다. 연 사람은 자동으로 찬성한다. 같은 라운드에 같은 대상의 투표가 열려 있으면 그 투표에 찬성한 것으로 처리한다. `voteType`은 `HINT`, `SKIP`이고 `HINT`는 `targetHintType`(힌트 종류)이 필요하다. 지금은 `SKIP`만 열 수 있다(「투표」) |
| SEND | `/app/votes/approve` | `{ "voteType": "SKIP" }` | 열린 투표에 찬성한다. 본문은 투표 열기와 같다. 열린 투표가 없으면(이미 통과했거나 라운드가 끝났으면) 무시한다 |
| SUBSCRIBE | `/user/queue/room` | 방 상태 | 방 만들기·참가하기 응답. 보낸 연결에만 온다 |
| SUBSCRIBE | `/topic/rooms/{roomId}` | 방 이벤트 | 방에 있는 모든 참가자에게 온다. 채팅도 이 토픽으로 온다(보낸 사람 포함) |
| SUBSCRIBE | `/user/queue/errors` | 에러 응답 | 메시지 처리 실패. 보낸 연결에만 온다 |

**방 상태**

```json
{
  "roomId": 1,
  "inviteCode": "A1B2C3",
  "status": "WAITING",
  "meId": 1,
  "participants": [{ "participantId": 1, "nickname": "방장", "tag": 1, "role": "HOST" }]
}
```

- `meId`는 이 메시지를 받는 참가자의 ID다.
- `inviteCode`는 숫자·영문 대문자 6자리다.
- `tag`는 방 안에서 유일한 입장 순서 번호다(방장 1, 나간 사람 번호는 다시 쓰지 않음). 화면에는 `nickname#tag`로 보여준다.

**방 이벤트**

| type | 의미 | 본문 |
| --- | --- | --- |
| `PARTICIPANT_JOINED` | 참가자가 들어왔다 | `{ "type": "PARTICIPANT_JOINED", "participantId": 3, "participants": [...] }` (들어온 사람 포함 전체) |
| `PARTICIPANT_LEFT` | 게스트가 나갔다 | `{ "type": "PARTICIPANT_LEFT", "participantId": 2, "participants": [...] }` (남은 참가자) |
| `ROOM_CLOSED` | 방장이 나가 방이 끝났다 | `{ "type": "ROOM_CLOSED", "participantId": 1 }` |
| `CHAT` | 참가자가 채팅을 보냈다 | 아래 「채팅」 |
| `GAME_STARTED` | 방장이 게임을 시작했다 | 아래 「게임」 |
| `ROUND_STARTED` | 라운드가 열렸다 | 아래 「게임」 |
| `ROUND_SOLVED` | 정답자가 확정됐다 | 아래 「게임」 |
| `GAME_FINISHED` | 승자가 목표 점수에 도달해 게임이 끝났다 | 아래 「게임」 |
| `STILL_CUT_REVEALED` | 스틸컷 게임에서 다음 스틸컷을 보여준다 | 아래 「스틸컷 영화 맞추기」 |
| `TURN_STARTED` | 영화 스무고개에서 새 차례가 시작됐다 | 아래 「영화 스무고개」 |
| `CLUE_SELECTED` | 영화 스무고개에서 차례 참가자가 단서를 골랐다(내용은 잠시 뒤 공개) | 아래 「영화 스무고개」 |
| `CLUE_REVEALED` | 영화 스무고개에서 고른 단서를 공개했다 | 아래 「영화 스무고개」 |
| `ANSWER_HINT_REVEALED` | 영화 스무고개에서 정답 힌트를 공개했다(라운드 시작 때 기본 힌트, 모든 단서가 열린 뒤 차례 참가자) | 아래 「영화 스무고개」 |
| `VOTE_UPDATED` | 투표가 열렸거나 찬성 현황이 바뀌었다(아직 통과 전) | 아래 「투표」 |
| `ROUND_SKIPPED` | 스킵 투표가 통과해 라운드가 정답자 없이 끝났다 | 아래 「투표」 |

**채팅**

```json
{ "type": "CHAT", "participantId": 2, "nickname": "감자", "tag": 2, "text": "안녕하세요", "sentAt": "2026-10-03T21:00:00" }
```

- 채팅은 저장하지 않는다. 방에 들어온 뒤 구독한 채팅만 받는다.
- `sentAt`은 서버가 받은 시각이다.

**게임**

```json
{ "type": "GAME_STARTED", "gameId": 1, "gameType": "MOVIE_STILL_CUT", "targetScore": 5, "scores": [{ "participantId": 1, "score": 0 }] }
{ "type": "ROUND_STARTED", "gameId": 1, "roundNo": 1, "startedAt": "2026-10-03T21:00:00" }
{
  "type": "ROUND_SOLVED", "gameId": 1, "roundNo": 1,
  "solverId": 2, "nickname": "감자", "tag": 2, "text": "기생충",
  "answer": "기생충", "subAnswer": "Parasite", "solvedAt": "2026-10-03T21:00:12",
  "scores": [{ "participantId": 1, "score": 0 }, { "participantId": 2, "score": 1 }],
  "nextRoundAt": "2026-10-03T21:00:15"
}
{ "type": "GAME_FINISHED", "gameId": 1, "winnerId": 2, "scores": [...] }
```

- 게임을 시작하면 `GAME_STARTED` 다음에 1라운드 `ROUND_STARTED`가 온다. 방 상태는 PLAYING이 되고 모든 점수는 0이다.
- `ROUND_STARTED`에는 정답이 없다. 정답은 라운드가 끝날 때 `ROUND_SOLVED`로 공개한다.
- 라운드 진행 중 채팅은 모두 정답 판정 대상이다. 가장 먼저 맞힌 채팅은 `CHAT` 대신 `ROUND_SOLVED`로 모두에게 간다(`text`가 그 채팅이다). 오답과 라운드 사이 채팅은 `CHAT`으로 간다.
- `scores`는 방에 있는 참가자 모두의 현재 게임 점수다.
- 게임이 계속되면 `nextRoundAt`(정답자 확정 3초 뒤)에 다음 라운드 `ROUND_STARTED`가 온다. 정답자가 목표 점수에 도달하면 `nextRoundAt`은 `null`이고 바로 `GAME_FINISHED`가 오며, 방은 WAITING으로 돌아간다.
- 방장이 나가 방이 끝나면 게임도 승자 없이 끝난다. 게임 이벤트는 따로 없고 `ROOM_CLOSED`만 온다.
- 시각(`startedAt`, `solvedAt`, `nextRoundAt`)은 서버 시각이다.

**스틸컷 영화 맞추기**

```json
{ "type": "STILL_CUT_REVEALED", "gameId": 1, "roundNo": 1, "order": 2, "total": 5,
  "imageUrl": "https://www.kobis.or.kr/common/mast/movie/...jpg",
  "revealedAt": "2026-10-04T21:00:10", "nextAt": "2026-10-04T21:00:20" }
```

- 스틸컷 게임(`MOVIE_STILL_CUT`) 라운드가 열리면 `ROUND_STARTED` 바로 뒤에 1번 스틸컷이 오고, 10초마다 다음 스틸컷이 온다. 새 스틸컷은 이전 스틸컷을 대체한다.
- `order`는 1부터 센 공개 순서(영화 스틸컷의 노출 순서), `total`은 그 영화의 스틸컷 수다.
- `nextAt`은 다음 스틸컷이 오는 시각이다. 마지막 스틸컷이면 `null`이다.
- 정답자가 나오면(`ROUND_SOLVED`) 그 라운드의 스틸컷은 더 오지 않는다.

**영화 스무고개**

```json
{ "type": "TURN_STARTED", "gameId": 1, "roundNo": 1, "participantId": 2,
  "deadline": "2026-10-31T21:00:10", "passedParticipantId": null }
{ "type": "CLUE_SELECTED", "gameId": 1, "roundNo": 1, "clueType": "DIRECTOR", "participantId": 2,
  "timedOut": false, "revealAt": "2026-10-31T21:00:07" }
{ "type": "CLUE_REVEALED", "gameId": 1, "roundNo": 1, "clueType": "DIRECTOR", "content": "봉준호",
  "revealedById": 2, "order": 1, "total": 8, "revealedAt": "2026-10-31T21:00:07" }
{ "type": "ANSWER_HINT_REVEALED", "gameId": 1, "roundNo": 1, "priority": "ANSWER_CHOSUNG", "content": "ㄱㅅㅊ",
  "nextPriority": "ANSWER_PARTIAL", "revealedById": 2, "revealedAt": "2026-10-31T21:02:00" }
```

- 영화 스무고개(`MOVIE_TWENTY_QUESTIONS`) 라운드가 열리면 `ROUND_STARTED` 바로 뒤에 기본 힌트 `ANSWER_HINT_REVEALED`(`priority`는 `ANSWER_MASK`, `revealedById`는 `null`)와 첫 `TURN_STARTED`가 차례로 온다. 차례 순서는 라운드마다 서버가 무작위로 정한다.
- 차례 참가자만 `/app/games/clues/reveal`로 단서를 고를 수 있다. 고르면 바로 `CLUE_SELECTED`(내용 없음)가 모두에게 오고, `revealAt`(3초 뒤)에 `CLUE_REVEALED`가 온 다음 다음 차례 `TURN_STARTED`가 온다. 마지막 단서(`order`가 `total`)를 연 뒤에도 열 정답 힌트가 남았으면 차례가 이어진다.
- 고른 뒤 공개 전까지는 아무도 고를 수 없고(`GAME_NOT_YOUR_TURN`), 차례 마감(10초)도 일어나지 않는다. 고른 참가자가 나가도 공개한다.
- 공개 전에 정답자가 나오거나(`ROUND_SOLVED`) 라운드가 스킵되면(`ROUND_SKIPPED`) 그 단서는 공개하지 않는다(`CLUE_REVEALED`가 오지 않는다).
- 단서가 남은 차례에 `deadline`(차례 시작 10초 뒤)까지 고르지 않으면 서버가 아직 열리지 않은 단서 중 하나를 무작위로 고른다. 이때 `CLUE_SELECTED`의 `timedOut`이 `true`이고 `participantId`는 그 차례 참가자다. 그 뒤는 직접 고를 때와 같다(`revealAt`에 `CLUE_REVEALED`, 다음 `TURN_STARTED`).
- 모든 단서가 열린 뒤 차례 참가자는 `/app/games/answer-hints/reveal`로 다음 우선순위 정답 힌트를 연다(3초 대기 없이 바로). `ANSWER_HINT_REVEALED`가 온 다음 다음 차례 `TURN_STARTED`가 온다. 공개 내용·우선순위는 `docs/DOMAIN.md` 「정답 힌트 공개 우선순위」를 따르고, `content`는 지금까지 공개한 정답 힌트 전체다. `nextPriority`는 다음에 열 수 있는 우선순위이고, `null`이면 더 열 힌트가 없어 차례가 더 오지 않는다.
- 정답 힌트 차례에 `deadline`까지 열지 않으면 다음 차례로 넘어가고, 새 `TURN_STARTED`의 `passedParticipantId`가 넘긴 참가자다. 그 외에는 `null`이다.
- 차례 참가자가 나가면 바로 다음 차례 `TURN_STARTED`가 온다. 나간 참가자의 차례는 건너뛴다.
- 단서 공개 내용: 관객 수는 1만 명 이상이면 `약 1,031만 명`(만 명 단위 반올림), 미만이면 `9,999명`, 없으면 `집계 X`. 개봉일은 `YYYY-MM-DD`, 감독·장르·제작 나라는 `, `로 잇고, 출연자는 앞 5명이다. 시놉시스는 정답·보조 정답을 `○○○`로 가리고, 없으면 `정보 없음`이다.
- 정답자가 나오거나(`ROUND_SOLVED`) 라운드가 스킵되면(`ROUND_SKIPPED`) 그 라운드의 차례는 더 오지 않는다. 라운드가 끝난 뒤나 스무고개가 아닌 게임에서 보낸 단서 열기는 무시한다.

**투표**

```json
{
  "type": "VOTE_UPDATED", "gameId": 1, "roundNo": 2, "voteType": "SKIP", "targetHintType": null,
  "initiatorId": 1, "approverIds": [1], "requiredApprovals": 2, "participantCount": 3
}
{
  "type": "ROUND_SKIPPED", "gameId": 1, "roundNo": 2, "answer": "기생충", "subAnswer": "Parasite",
  "skippedAt": "2026-10-03T21:01:00", "nextRoundAt": "2026-10-03T21:01:03"
}
```

- 투표는 라운드 진행 중에만 열 수 있다. 통과 기준은 `docs/DOMAIN.md` 3-4 「통과 기준」이다(2명 이하 전원 찬성, 3명 이상 과반수 찬성). 반대 표시와 시간 제한은 없다.
- 투표를 열거나 찬성했는데 아직 통과 기준을 채우지 못했으면 `VOTE_UPDATED`가 온다. 게스트가 나가면 줄어든 인원으로 다시 판정해, 통과하지 않았으면 `VOTE_UPDATED`(`PARTICIPANT_LEFT` 뒤)가 온다.
- `approverIds`는 찬성한 참가자 중 방에 남아 있는 참가자, `requiredApprovals`는 통과에 필요한 찬성 수, `participantCount`는 판정할 때 방에 있던 인원이다. 한 라운드에 같은 종류·대상의 투표는 하나뿐이므로 `voteType`과 `targetHintType`으로 투표를 구분한다.
- 스킵 투표가 통과하면 `VOTE_UPDATED` 대신 `ROUND_SKIPPED`가 온다. 정답을 공개하고, 점수는 바뀌지 않으며, `nextRoundAt`(3초 뒤)에 다음 라운드 `ROUND_STARTED`가 온다. 스틸컷과 스무고개 차례·단서는 더 오지 않는다.
- 정답자가 나오거나(`ROUND_SOLVED`) 방장이 나가면 통과하지 못한 투표는 끝난다. 따로 이벤트는 없다.
- 투표 결과는 알림(과 다음 라운드 예약)을 보낸 뒤 마지막에 저장한다. 저장하다 서버 오류가 나면 알림과 다음 라운드는 그대로 진행되고, 보낸 사람의 에러 큐로 `COMMON_INTERNAL_ERROR`가 온다.

**에러**

본문은 HTTP 에러 응답과 같은 형식(`code`, `message`, 검증 실패면 `errors`)이다. 방·채팅·게임·투표 관련 코드:

| code | 상황 |
| --- | --- |
| `COMMON_INVALID_REQUEST` | 닉네임이 비었거나 10자를 넘는다. 채팅이 비었거나 100자를 넘는다. 게임 종류가 없거나 목표 점수가 1~50이 아니다. 투표 종류가 없다 |
| `ROOM_ALREADY_JOINED` | 이미 방에 들어가 있는 연결이 방을 또 만들거나 다른 방에 들어간다 |
| `ROOM_INVITE_CODE_EXHAUSTED` | 겹치지 않는 초대 코드를 만들지 못했다 |
| `ROOM_INVALID_INVITE_CODE` | 초대 코드가 숫자·영문 6자리가 아니다 |
| `ROOM_NOT_FOUND` | 그 초대 코드의 방이 없다(방장이 나가 닫힌 방 포함) |
| `ROOM_FULL` | 방 인원(10명)이 가득 찼다 |
| `ROOM_ALREADY_PLAYING` | 게임이 진행 중인 방이다 |
| `ROOM_NOT_JOINED` | 방에 들어가 있지 않은 연결이 채팅을 보내거나 게임을 시작하거나 투표한다 |
| `GAME_INVALID_TYPE` | 게임 종류 코드가 올바르지 않다 |
| `GAME_NOT_HOST` | 방장이 아닌 참가자가 게임을 시작한다 |
| `GAME_ALREADY_PLAYING` | 이미 게임이 진행 중인 방에서 게임을 시작한다 |
| `GAME_INVALID_CLUE_TYPE` | 단서 종류 코드가 올바르지 않다 |
| `GAME_NOT_YOUR_TURN` | 차례가 아닌 참가자가 단서를 고르거나 정답 힌트를 연다(고른 단서가 공개되기 전 포함) |
| `GAME_CLUE_ALREADY_REVEALED` | 그 라운드에서 이미 열린 단서를 다시 고른다 |
| `GAME_ANSWER_HINT_NOT_OPEN` | 영화 스무고개에서 아직 열리지 않은 단서가 있는데 정답 힌트를 연다 |
| `GAME_NO_MORE_ANSWER_HINT` | 더 열 정답 힌트가 없다. 스무고개는 더 열 힌트가 없으면 차례가 끝나므로 정상 흐름에서는 오지 않는다 |
| `GAME_QUESTION_NOT_FOUND` | 그 게임 종류로 출제할 수 있는(승인되고 활성인) 문제가 없다 |
| `VOTE_INVALID_TYPE` | 투표 종류 코드가 올바르지 않다 |
| `VOTE_INVALID_TARGET` | 힌트 종류 코드가 올바르지 않거나, 스킵 투표에 대상 힌트가 있거나, 힌트 투표에 대상 힌트가 없다 |
| `VOTE_UNSUPPORTED_TYPE` | 아직 열 수 없는 투표 종류(힌트)다 |
| `VOTE_ROUND_NOT_IN_PROGRESS` | 진행 중인 라운드가 없을 때(게임 전, 정답 공개 중) 투표를 연다 |

---
