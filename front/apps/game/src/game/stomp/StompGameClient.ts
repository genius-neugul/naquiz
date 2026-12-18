import { Client, type IMessage } from "@stomp/stompjs";
import { ANSWER_HINT_PRIORITY_LABEL, CLUES, HINT_LABEL, TARGET_SCORE_MAX, TARGET_SCORE_MIN, type AnswerHintPriority, type ClueType, type GameType, type HintType } from "@naquiz/shared";
import type { GameClient } from "../GameClient";
import { displayName } from "../selectors";
import type { ChatMessage, Participant, ParticipantRole, RoomState, RoomStatus, Round, RoundLog, Vote, VoteType } from "../types";

/** 서버 규격: docs/API.md 「실시간 메시지(STOMP) 규격」 */
interface ParticipantResponse {
  participantId: number;
  nickname: string;
  tag: number;
  role: ParticipantRole;
}

interface RoomResponse {
  roomId: number;
  inviteCode: string;
  status: RoomStatus;
  meId: number;
  participants: ParticipantResponse[];
}

type RoomEvent =
  | { type: "PARTICIPANT_JOINED"; participantId: number; participants: ParticipantResponse[] }
  | { type: "PARTICIPANT_LEFT"; participantId: number; participants: ParticipantResponse[] }
  | { type: "ROOM_CLOSED"; participantId: number }
  | ChatMessageResponse
  | GameStartedResponse
  | RoundStartedResponse
  | RoundSolvedResponse
  | GameFinishedResponse
  | StillCutRevealedResponse
  | TurnStartedResponse
  | ClueSelectedResponse
  | ClueRevealedResponse
  | AnswerHintRevealedResponse
  | VoteUpdatedResponse
  | RoundSkippedResponse;

interface ScoreResponse {
  participantId: number;
  score: number;
}

interface GameStartedResponse {
  type: "GAME_STARTED";
  gameId: number;
  gameType: GameType;
  targetScore: number;
  scores: ScoreResponse[];
}

interface RoundStartedResponse {
  type: "ROUND_STARTED";
  gameId: number;
  roundNo: number;
  startedAt: string;
}

/** 정답 채팅은 CHAT 대신 이 이벤트로 온다. 게임이 끝났으면 nextRoundAt이 null이다 */
interface RoundSolvedResponse {
  type: "ROUND_SOLVED";
  gameId: number;
  roundNo: number;
  solverId: number;
  nickname: string;
  tag: number;
  text: string;
  answer: string;
  subAnswer: string | null;
  solvedAt: string;
  scores: ScoreResponse[];
  nextRoundAt: string | null;
}

/** 아직 통과하지 않은 투표의 현황. approverIds는 접속 중인 참가자의 찬성만 담는다 */
interface VoteUpdatedResponse {
  type: "VOTE_UPDATED";
  gameId: number;
  roundNo: number;
  voteType: VoteType;
  targetHintType: HintType | null;
  initiatorId: number;
  approverIds: number[];
  requiredApprovals: number;
  participantCount: number;
}

/** 스킵 투표가 통과해 정답자 없이 끝난 라운드. 정답을 공개하고 nextRoundAt에 다음 라운드가 열린다 */
interface RoundSkippedResponse {
  type: "ROUND_SKIPPED";
  gameId: number;
  roundNo: number;
  answer: string;
  subAnswer: string | null;
  skippedAt: string;
  nextRoundAt: string;
}

/** 스틸컷 게임. 새 스틸컷은 이전 것을 대체한다. 마지막 컷이면 nextAt이 null이다 */
interface StillCutRevealedResponse {
  type: "STILL_CUT_REVEALED";
  gameId: number;
  roundNo: number;
  order: number;
  total: number;
  imageUrl: string;
  revealedAt: string;
  nextAt: string | null;
}

/** 영화 스무고개 차례. deadline까지 고르지 않으면 서버가 남은 단서 중 하나를 무작위로 고른다(CLUE_SELECTED, timedOut) */
interface TurnStartedResponse {
  type: "TURN_STARTED";
  gameId: number;
  roundNo: number;
  participantId: number;
  deadline: string;
  /** 정답 힌트 차례에 10초 안에 열지 않아 차례를 넘긴 참가자. 그 외에는 null */
  passedParticipantId: number | null;
}

/** 영화 스무고개 정답 힌트 공개. 라운드 시작 때 기본 힌트(revealedById null), 모든 단서가 열린 뒤 차례 참가자가 연다 */
interface AnswerHintRevealedResponse {
  type: "ANSWER_HINT_REVEALED";
  gameId: number;
  roundNo: number;
  priority: AnswerHintPriority;
  content: string;
  /** 다음에 열 수 있는 우선순위. 더 열 힌트가 없으면 null */
  nextPriority: AnswerHintPriority | null;
  revealedById: number | null;
  revealedAt: string;
}

/** 영화 스무고개 단서 선택. 내용은 revealAt에 CLUE_REVEALED로 온다. timedOut이면 시간이 지나 서버가 무작위로 골랐다 */
interface ClueSelectedResponse {
  type: "CLUE_SELECTED";
  gameId: number;
  roundNo: number;
  clueType: ClueType;
  participantId: number;
  timedOut: boolean;
  revealAt: string;
}

/** 영화 스무고개 단서 공개. order가 total이면 모든 단서가 열렸다 */
interface ClueRevealedResponse {
  type: "CLUE_REVEALED";
  gameId: number;
  roundNo: number;
  clueType: ClueType;
  content: string;
  revealedById: number;
  order: number;
  total: number;
  revealedAt: string;
}

interface GameFinishedResponse {
  type: "GAME_FINISHED";
  gameId: number;
  winnerId: number;
  scores: ScoreResponse[];
}

interface ChatMessageResponse {
  type: "CHAT";
  participantId: number;
  nickname: string;
  tag: number;
  text: string;
  sentAt: string;
}

interface ErrorResponse {
  code: string;
  message: string;
}

interface Pending {
  resolve: (state: RoomState) => void;
  reject: (error: Error) => void;
}

const DEFAULT_TARGET_SCORE = 5;
/** 화면에 남겨 두는 최근 채팅 수 */
const CHAT_LIMIT = 200;

function defaultBrokerUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss" : "ws";
  return `${protocol}://${window.location.host}/ws`;
}

/**
 * 게임 서버(game-api)에 STOMP로 붙는 GameClient. 방 만들기·참가하기·나가기, 채팅(정답 제출 겸), 게임 시작·라운드 진행·스틸컷 공개·투표를
 * 서버로 처리한다. 게임 상태는 서버 이벤트로만 바꾼다.
 * 서버는 연결 하나를 참가자 한 명으로 보므로 방을 나가면 연결도 닫는다(재접속 없음).
 */
export class StompGameClient implements GameClient {
  private state: RoomState | null = null;
  private readonly listeners = new Set<() => void>();
  private client: Client | null = null;
  private pending: Pending | null = null;
  private messageSeq = 0;

  constructor(private readonly brokerUrl: string = defaultBrokerUrl()) {}

  getState = (): RoomState | null => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  async createRoom(nickname: string): Promise<RoomState> {
    return this.request("/app/rooms/create", { nickname: this.guestName(nickname) });
  }

  /** 초대 코드는 서버가 앞뒤 공백을 빼고 대문자로 바꿔 받는다 */
  async joinRoom(inviteCode: string, nickname: string): Promise<RoomState> {
    return this.request("/app/rooms/join", { inviteCode, nickname: this.guestName(nickname) });
  }

  leaveRoom(): void {
    if (this.client?.connected) {
      this.client.publish({ destination: "/app/rooms/leave" });
    }
    this.disconnect();
  }

  sendChat(text: string): void {
    const message = text.trim();
    if (!message || !this.client?.connected) return;
    this.client.publish({ destination: "/app/rooms/chat", body: JSON.stringify({ text: message }) });
  }

  // 게임 종류·목표 점수는 시작할 때 한 번에 보낸다. 고르는 중인 값은 방장 화면에만 둔다.
  selectGame(gameType: GameType): void {
    if (!this.state || this.state.status !== "WAITING") return;
    this.setState({ ...this.state, gameType });
  }

  setTargetScore(score: number): void {
    if (!this.state || this.state.status !== "WAITING") return;
    const targetScore = Math.min(TARGET_SCORE_MAX, Math.max(TARGET_SCORE_MIN, Math.round(score)));
    this.setState({ ...this.state, targetScore });
  }

  startGame(): void {
    if (!this.state || !this.client?.connected) return;
    const { gameType, targetScore } = this.state;
    this.client.publish({ destination: "/app/games/start", body: JSON.stringify({ gameType, targetScore }) });
  }

  dismissResult(): void {
    if (!this.state) return;
    this.setState({ ...this.state, result: null });
  }

  // 서버가 받지 않는 종류(통과 처리가 없는 투표)는 에러 큐로 VOTE_UNSUPPORTED_TYPE이 온다.
  openVote(type: VoteType, targetHintType?: HintType): void {
    if (!this.client?.connected) return;
    this.client.publish({ destination: "/app/votes/open", body: JSON.stringify({ voteType: type, targetHintType: targetHintType ?? null }) });
  }

  approveVote(voteId: string): void {
    const vote = this.state?.round?.votes.find((v) => v.id === voteId);
    if (!vote || !this.client?.connected) return;
    this.client.publish({ destination: "/app/votes/approve", body: JSON.stringify({ voteType: vote.type, targetHintType: vote.targetHintType }) });
  }

  // 차례인지는 서버가 판정한다. 차례가 아니면 에러 큐로 알려준다.
  pickClue(clueType: ClueType): void {
    if (!this.state?.round || !this.client?.connected) return;
    this.client.publish({ destination: "/app/games/clues/reveal", body: JSON.stringify({ clueType }) });
  }

  // 오류 신고는 아직 서버에 없다. 서버 규격이 생기면 채운다.
  // 차례·공개 조건은 서버가 판정한다. 안 되면 에러 큐로 알려준다.
  openAnswerHint(): void {
    if (!this.state?.round || !this.client?.connected) return;
    this.client.publish({ destination: "/app/games/answer-hints/reveal", body: "{}" });
  }
  report(): void {}

  // 방 만들기·참가하기 공통: 보낸 뒤 /user/queue/room 응답(또는 에러 큐)을 기다린다.
  private async request(destination: string, body: object): Promise<RoomState> {
    if (this.pending) throw new Error("방에 들어가는 중이에요.");
    const client = await this.connect();
    return new Promise<RoomState>((resolve, reject) => {
      this.pending = { resolve, reject };
      client.publish({ destination, body: JSON.stringify(body) });
    });
  }

  private connect(): Promise<Client> {
    if (this.client?.connected) return Promise.resolve(this.client);
    this.client?.deactivate();
    return new Promise<Client>((resolve, reject) => {
      const client = new Client({
        brokerURL: this.brokerUrl,
        // 재접속하면 서버는 새 참가자로 보므로 자동 재연결하지 않는다.
        reconnectDelay: 0,
        onConnect: () => {
          client.subscribe("/user/queue/room", (message) => this.onRoom(message));
          client.subscribe("/user/queue/errors", (message) => this.onError(message));
          resolve(client);
        },
        onStompError: (frame) => reject(new Error(frame.headers["message"] ?? "게임 서버와 연결하지 못했어요.")),
        onWebSocketError: () => reject(new Error("게임 서버와 연결하지 못했어요.")),
        onWebSocketClose: () => this.onClosed(),
      });
      this.client = client;
      client.activate();
    });
  }

  private disconnect(): void {
    const client = this.client;
    this.client = null;
    void client?.deactivate();
    this.setState(null);
  }

  private onRoom(message: IMessage): void {
    const room = JSON.parse(message.body) as RoomResponse;
    this.state = {
      inviteCode: room.inviteCode,
      status: room.status,
      meId: String(room.meId),
      participants: room.participants.map(toParticipant),
      gameType: "SONG",
      targetScore: DEFAULT_TARGET_SCORE,
      round: null,
      rounds: [],
      result: null,
      chat: [],
      reportedRounds: [],
    };
    const host = this.state.participants.find((p) => p.role === "HOST");
    const meIsHost = host?.id === this.state.meId;
    this.system(
      meIsHost || !host
        ? `방을 만들었어요 · 초대 코드 ${room.inviteCode}`
        : `초대 코드 ${room.inviteCode} 방에 들어왔어요 · 방장은 ${displayName(host)}님이에요`,
    );
    // 방 토픽 구독은 연결을 닫을 때 함께 사라진다.
    this.client?.subscribe(`/topic/rooms/${room.roomId}`, (event) => this.onRoomEvent(event));
    this.pending?.resolve(this.state);
    this.pending = null;
  }

  private onRoomEvent(message: IMessage): void {
    const event = JSON.parse(message.body) as RoomEvent;
    if (event.type === "ROOM_CLOSED") {
      this.disconnect();
      return;
    }
    if (!this.state) return;
    switch (event.type) {
      case "CHAT":
        this.onChat(event);
        return;
      case "GAME_STARTED":
        this.onGameStarted(event);
        return;
      case "ROUND_STARTED":
        this.onRoundStarted(event);
        return;
      case "ROUND_SOLVED":
        this.onRoundSolved(event);
        return;
      case "GAME_FINISHED":
        this.onGameFinished(event);
        return;
      case "STILL_CUT_REVEALED":
        this.onStillCutRevealed(event);
        return;
      case "TURN_STARTED":
        this.onTurnStarted(event);
        return;
      case "CLUE_SELECTED":
        this.onClueSelected(event);
        return;
      case "CLUE_REVEALED":
        this.onClueRevealed(event);
        return;
      case "ANSWER_HINT_REVEALED":
        this.onAnswerHintRevealed(event);
        return;
      case "VOTE_UPDATED":
        this.onVoteUpdated(event);
        return;
      case "ROUND_SKIPPED":
        this.onRoundSkipped(event);
        return;
    }
    // 게임 중에 들어오고 나가도 남은 참가자의 점수는 그대로 둔다.
    const participants = event.participants.map(toParticipant).map((p) => {
      const current = this.state?.participants.find((c) => c.id === p.id);
      return current ? { ...p, score: current.score, scoredAt: current.scoredAt } : p;
    });
    if (event.type === "PARTICIPANT_JOINED") {
      // 내가 들어온 이벤트는 방 상태 응답에서 이미 반영했다.
      if (String(event.participantId) === this.state.meId) return;
      const joined = participants.find((p) => p.id === String(event.participantId));
      this.setState({ ...this.state, participants });
      if (joined) this.system(`${displayName(joined)}님이 들어왔어요`);
      return;
    }
    const left = this.state.participants.find((p) => p.id === String(event.participantId));
    this.setState({ ...this.state, participants });
    if (left) this.system(`${displayName(left)}님이 나갔어요`);
  }

  private onChat(chat: ChatMessageResponse): void {
    this.post({
      id: `chat-${++this.messageSeq}`,
      kind: "chat",
      participantId: String(chat.participantId),
      nickname: chat.nickname,
      tag: chat.tag,
      text: chat.text,
    });
  }

  private onGameStarted(event: GameStartedResponse): void {
    if (!this.state) return;
    this.setState({
      ...this.state,
      status: "PLAYING",
      gameType: event.gameType,
      targetScore: event.targetScore,
      participants: withScores(this.state.participants, event.scores, null),
      round: null,
      rounds: [],
      result: null,
    });
    this.system(`게임을 시작했어요 · 목표 ${event.targetScore}점`);
  }

  private onRoundStarted(event: RoundStartedResponse): void {
    if (!this.state) return;
    const round: Round = {
      roundNo: event.roundNo,
      startedAt: Date.parse(event.startedAt),
      status: "IN_PROGRESS",
      answerMeta: "",
      hints: [],
      nextAnswerHint: null,
      clues: [],
      turn: null,
      selectedClue: null,
      stillCut: null,
      audioSeconds: null,
      votes: [],
      result: null,
    };
    this.setState({ ...this.state, round });
    this.system(`${event.roundNo}번째 문제`);
  }

  private onRoundSolved(event: RoundSolvedResponse): void {
    const state = this.state;
    if (!state) return;
    const solverId = String(event.solverId);
    const solverName = `${event.nickname}#${event.tag}`;
    const solvedAt = Date.parse(event.solvedAt);
    const round = state.round;
    const solvedSeconds = round ? Math.round((solvedAt - round.startedAt) / 100) / 10 : null;
    const answer = event.subAnswer ? `${event.answer} (${event.subAnswer})` : event.answer;
    const log: RoundLog = {
      roundNo: event.roundNo,
      answer,
      solverId,
      solverNickname: solverName,
      solvedSeconds,
      revealedHintCount: round ? round.hints.length + round.clues.length : 0,
      status: "SOLVED",
    };
    this.setState({
      ...state,
      participants: withScores(state.participants, event.scores, solverId),
      rounds: [...state.rounds, log],
      round: round && {
        ...round,
        status: "SOLVED",
        votes: [],
        turn: null,
        selectedClue: null,
        stillCut: round.stillCut ? { ...round.stillCut, nextAt: null } : null,
        result: {
          answer: event.answer,
          subAnswer: event.subAnswer ?? "",
          detail: "",
          solverId,
          solverNickname: solverName,
          solvedSeconds,
          nextAt: event.nextRoundAt ? Date.parse(event.nextRoundAt) : Date.now(),
        },
      },
    });
    this.post({ id: `chat-${++this.messageSeq}`, kind: "correct", participantId: solverId, nickname: event.nickname, tag: event.tag, text: event.text });
    this.system(`정답은 ${answer}`);
  }

  // 서버는 같은 라운드에 같은 대상의 투표를 하나만 연다. 그래서 종류와 대상으로 투표를 구분한다.
  private onVoteUpdated(event: VoteUpdatedResponse): void {
    const state = this.state;
    const round = state?.round;
    if (!state || !round || round.roundNo !== event.roundNo || round.status !== "IN_PROGRESS") return;
    const id = `${event.voteType}:${event.targetHintType ?? ""}`;
    const current = round.votes.find((v) => v.id === id);
    const initiator = state.participants.find((p) => p.id === String(event.initiatorId));
    const vote: Vote = {
      id,
      type: event.voteType,
      targetHintType: event.targetHintType,
      // 발의자가 나갔으면 처음 받았을 때의 이름을 그대로 쓴다.
      initiatorNickname: current?.initiatorNickname ?? (initiator ? displayName(initiator) : "누군가"),
      approvals: event.approverIds.map(String),
    };
    if (!current) this.system(`${vote.initiatorNickname}님이 '${voteLabel(vote)}' 투표를 열었어요`);
    this.setState({
      ...state,
      round: { ...round, votes: current ? round.votes.map((v) => (v.id === id ? vote : v)) : [...round.votes, vote] },
    });
  }

  private onRoundSkipped(event: RoundSkippedResponse): void {
    const state = this.state;
    if (!state) return;
    const round = state.round;
    const answer = event.subAnswer ? `${event.answer} (${event.subAnswer})` : event.answer;
    const log: RoundLog = {
      roundNo: event.roundNo,
      answer,
      solverId: null,
      solverNickname: null,
      solvedSeconds: null,
      revealedHintCount: round ? round.hints.length + round.clues.length : 0,
      status: "SKIPPED",
    };
    this.setState({
      ...state,
      rounds: [...state.rounds, log],
      round: round && {
        ...round,
        status: "SKIPPED",
        votes: [],
        turn: null,
        selectedClue: null,
        stillCut: round.stillCut ? { ...round.stillCut, nextAt: null } : null,
        result: {
          answer: event.answer,
          subAnswer: event.subAnswer ?? "",
          detail: "",
          solverId: null,
          solverNickname: null,
          solvedSeconds: null,
          nextAt: Date.parse(event.nextRoundAt),
        },
      },
    });
    this.system("투표 통과 · 스킵");
    this.system(`정답은 ${answer}`);
  }

  private onStillCutRevealed(event: StillCutRevealedResponse): void {
    const round = this.state?.round;
    if (!this.state || !round || round.roundNo !== event.roundNo || round.status !== "IN_PROGRESS") return;
    this.setState({
      ...this.state,
      round: {
        ...round,
        stillCut: {
          index: event.order - 1,
          total: event.total,
          imageUrl: event.imageUrl,
          shownAt: Date.parse(event.revealedAt),
          nextAt: event.nextAt ? Date.parse(event.nextAt) : null,
        },
      },
    });
  }

  private onTurnStarted(event: TurnStartedResponse): void {
    const round = this.state?.round;
    if (!this.state || !round || round.roundNo !== event.roundNo || round.status !== "IN_PROGRESS") return;
    if (event.passedParticipantId !== null) {
      this.system(`${this.nameOf(event.passedParticipantId)}님이 10초 안에 열지 않아 차례가 넘어갔어요`);
    }
    this.setState({
      ...this.state,
      round: { ...round, turn: { participantId: String(event.participantId), deadline: Date.parse(event.deadline) } },
    });
  }

  private onAnswerHintRevealed(event: AnswerHintRevealedResponse): void {
    const round = this.state?.round;
    if (!this.state || !round || round.roundNo !== event.roundNo || round.status !== "IN_PROGRESS") return;
    const hint = { type: "ANSWER_HINT" as const, priority: event.priority, content: event.content };
    // 다음 차례는 TURN_STARTED로 따로 온다. 그 전까지는 아무도 열 수 없다.
    const turn = event.revealedById === null ? round.turn : null;
    this.setState({ ...this.state, round: { ...round, hints: [...round.hints, hint], nextAnswerHint: event.nextPriority, turn } });
    if (event.revealedById !== null) {
      this.system(`${this.nameOf(event.revealedById)}님이 '${ANSWER_HINT_PRIORITY_LABEL[event.priority]}'을(를) 열었어요`);
    }
  }

  private onClueRevealed(event: ClueRevealedResponse): void {
    const round = this.state?.round;
    if (!this.state || !round || round.roundNo !== event.roundNo || round.status !== "IN_PROGRESS") return;
    const name = this.nameOf(event.revealedById);
    const clues = [...round.clues, { type: event.clueType, content: event.content, revealedBy: name }];
    const allRevealed = event.order >= event.total;
    // 다음 차례는 TURN_STARTED로 따로 온다. 그 전까지는 아무도 고를 수 없다.
    this.setState({ ...this.state, round: { ...round, clues, turn: null, selectedClue: null } });
    this.system(`${name}님이 '${clueLabel(event.clueType)}' 단서를 열었어요`);
    if (allRevealed) this.system(round.nextAnswerHint ? "모든 단서가 열렸어요 · 이제 차례대로 정답 힌트를 열 수 있어요" : "모든 단서가 열렸어요");
  }

  private onClueSelected(event: ClueSelectedResponse): void {
    const round = this.state?.round;
    if (!this.state || !round || round.roundNo !== event.roundNo || round.status !== "IN_PROGRESS") return;
    const selectedClue = { type: event.clueType, participantId: String(event.participantId), revealAt: Date.parse(event.revealAt) };
    this.setState({ ...this.state, round: { ...round, turn: null, selectedClue } });
    const name = this.nameOf(event.participantId);
    const label = clueLabel(event.clueType);
    this.system(event.timedOut ? `${name}님이 10초 안에 고르지 않아 '${label}' 단서를 무작위로 골랐어요` : `${name}님이 '${label}' 단서를 골랐어요`);
  }

  private nameOf(participantId: number): string {
    const participant = this.state?.participants.find((p) => p.id === String(participantId));
    return participant ? displayName(participant) : "나간 참가자";
  }

  private onGameFinished(event: GameFinishedResponse): void {
    const state = this.state;
    if (!state) return;
    const participants = withScores(state.participants, event.scores, null);
    const winner = participants.find((p) => p.id === String(event.winnerId));
    this.setState({
      ...state,
      status: "WAITING",
      participants,
      round: null,
      result: {
        gameType: state.gameType,
        targetScore: state.targetScore,
        winnerId: winner?.id ?? null,
        ranking: [...participants].sort((a, b) => b.score - a.score),
        rounds: state.rounds,
      },
    });
    if (winner) this.system(`${displayName(winner)}님이 목표 ${state.targetScore}점에 도달했어요 · 게임이 끝났어요`);
  }

  private onError(message: IMessage): void {
    const error = JSON.parse(message.body) as ErrorResponse;
    if (this.pending) {
      this.pending.reject(new Error(error.message));
      this.pending = null;
      return;
    }
    this.system(error.message);
  }

  private onClosed(): void {
    this.pending?.reject(new Error("게임 서버와 연결이 끊겼어요."));
    this.pending = null;
    // 연결이 끊기면 서버가 퇴장 처리하므로 화면도 방에서 나온다.
    if (this.state) this.setState(null);
  }

  private system(text: string): void {
    this.post({ id: `sys-${++this.messageSeq}`, kind: "system", text });
  }

  private post(message: ChatMessage): void {
    if (!this.state) return;
    this.setState({ ...this.state, chat: [...this.state.chat, message].slice(-CHAT_LIMIT) });
  }

  private setState(state: RoomState | null): void {
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }

  private guestName(nickname: string): string {
    return nickname.trim() || `손님${Math.floor(10 + Math.random() * 90)}`;
  }
}

function clueLabel(clueType: ClueType): string {
  return CLUES.find(([type]) => type === clueType)?.[1] ?? clueType;
}

/** 서버가 보낸 점수로 바꾼다. 점수를 얻은 정답자는 강조 시각을 남긴다 */
function withScores(participants: Participant[], scores: ScoreResponse[], scorerId: string | null): Participant[] {
  return participants.map((p) => {
    const score = scores.find((s) => String(s.participantId) === p.id)?.score ?? p.score;
    return { ...p, score, scoredAt: p.id === scorerId ? Date.now() : p.scoredAt };
  });
}

function voteLabel(vote: Vote): string {
  return vote.type === "SKIP" || !vote.targetHintType ? "스킵" : HINT_LABEL[vote.targetHintType];
}

function toParticipant(participant: ParticipantResponse): Participant {
  return {
    id: String(participant.participantId),
    nickname: participant.nickname,
    tag: participant.tag,
    role: participant.role,
    score: 0,
    scoredAt: null,
  };
}
