"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import {
  deriveEarlyLeave,
  firstDayOffset,
  getDutyWeeks,
  getMonthDays,
  todayKey,
  weekdayLabels,
} from "../../lib/calendar";
import { TYPE_SLUG } from "../../lib/events";
import { daysOffByDate, dutySlotsFor, teacherMeetingDays } from "../../lib/duty-rules";

import EventModal from "./EventModal";
import DutyModal from "./DutyModal";
import LockControl from "./LockControl";
import DayCard from "./DayCard";
import DayEventsModal from "./DayEventsModal";
import PrintSheet from "./PrintSheet";
import SchedulePrintSheet from "./SchedulePrintSheet";
import EventLabel, { eventAriaLabel } from "./EventLabel";
import EventCategoryLegend from "./EventCategoryLegend";
import ChristmasSnowfall from "./ChristmasSnowfall";
import {
  VIEW_STORAGE_KEY,
  toDateKey,
  calendarPosition,
  buildEventsByDay,
  sortEvents,
  buildEventSpans,
  readEditableCache,
  writeEditableCache,
} from "./calendarUtils";

const useClientLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

const LOGO_EASTER_EGG_CLICKS = 5;
const LOGO_EASTER_EGG_WINDOW_MS = 1500;

/**
 * 캘린더 전체 레이아웃과 상태 관리를 담당하는 메인 컴포넌트입니다.
 */
export default function CalendarClient({
  month,
  displayMonth,
  year,
  monthIndex,
  prevMonth,
  nextMonth,
  assignments,
  holidays,
  carryMeetingDays = [],
  eventList = [],
  staffList = [],
}) {
  const router = useRouter();
  const logoClickCountRef = useRef(0);
  const logoClickTimerRef = useRef(null);
  const [activeView, setActiveView] = useState("duty");
  const [modal, setModal] = useState(null);
  const [dayEventsModal, setDayEventsModal] = useState(null);
  const [dutyModal, setDutyModal] = useState(null);
  const [editable, setEditable] = useState(false);
  const [pinPrompting, setPinPrompting] = useState(false);
  const dutyPressTimerRef = useRef(null);
  const dutyPressOriginRef = useRef(null);
  const [localAssignments, setLocalAssignments] = useState(assignments);
  const [localEventList, setLocalEventList] = useState(() => sortEvents(eventList));
  const [todayDateKey, setTodayDateKey] = useState(() => todayKey());

  useEffect(() => {
    const timer = setInterval(() => setTodayDateKey(todayKey()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useClientLayoutEffect(() => {
    const savedView = window.localStorage.getItem(VIEW_STORAGE_KEY);
    if (savedView === "duty" || savedView === "events") {
      setActiveView(savedView);
    }
  }, [month]);

  useEffect(() => {
    setLocalEventList(sortEvents(eventList));
  }, [eventList]);

  useEffect(() => {
    setLocalAssignments(assignments);
  }, [assignments]);

  // 편집 세션(쿠키) 유효 여부 조회 — 정적 페이지라 클라이언트에서 확인한다.
  // 월 이동은 라우트 전환이라 이 컴포넌트가 매번 재마운트되므로, 최근 확인 결과를
  // sessionStorage에 짧게 캐시해 스와이프로 빠르게 넘길 때 API 왕복을 줄인다.
  useEffect(() => {
    const cached = readEditableCache();
    if (cached !== null) {
      setEditable(cached);
      return;
    }
    let alive = true;
    fetch("/api/edit-session")
      .then((res) => res.json())
      .then((data) => {
        if (!alive) return;
        const value = Boolean(data?.editable);
        setEditable(value);
        writeEditableCache(value);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // 잠금/해제 등으로 편집 상태가 바뀌면 캐시도 즉시 갱신한다(stale 방지).
  const handleEditableChange = (value) => {
    setEditable(value);
    writeEditableCache(value);
  };

  useEffect(() => {
    router.prefetch(`/${prevMonth}`);
    router.prefetch(`/${nextMonth}`);
  }, [nextMonth, prevMonth, router]);

  const monthStart = `${month}-01`;
  const monthEnd = toDateKey(new Date(Date.UTC(year, monthIndex + 1, 0)));
  const localEvents = useMemo(
    () => buildEventsByDay(localEventList, monthStart, monthEnd),
    [localEventList, monthStart, monthEnd],
  );
  const days = useMemo(
    () =>
      getMonthDays(year, monthIndex, {
        holidays,
        assignments: localAssignments,
        events: localEvents,
      }),
    [year, monthIndex, holidays, localAssignments, localEvents],
  );
  const weeks = useMemo(() => getDutyWeeks(days), [days]);
  // 교사회의 날 오전 당직은 다음 근무일 조기퇴근(발효일 규칙). 전월 마지막 당직일 회의는 서버가 넘겨준다.
  const meetingDays = useMemo(
    () => [...carryMeetingDays, ...teacherMeetingDays(localEventList)],
    [carryMeetingDays, localEventList],
  );
  // 다음 근무일 조기퇴근이 본인 연차와 겹치면 그다음 근무일로 미룬다.
  const daysOff = useMemo(
    () => daysOffByDate(localEventList, staffList.map((staff) => staff.name)),
    [localEventList, staffList],
  );
  const earlyLeave = useMemo(
    () => deriveEarlyLeave(localAssignments, holidays, meetingDays, daysOff),
    [localAssignments, holidays, meetingDays, daysOff],
  );
  const offset = firstDayOffset(year, monthIndex);
  const trailingEmptyCount = Math.max(0, 42 - offset - days.length);
  // 당직 규칙은 발효일에 따라 바뀐다. 범례·인쇄는 이 달 1일 기준 규칙을 쓴다.
  const monthDutySlots = useMemo(() => dutySlotsFor(monthStart), [monthStart]);
  const dutyPrintTitle = `${displayMonth} 당직 및 조기퇴근`;
  const schedulePrintTitle = `${displayMonth} 일정표`;
  const { spans: eventSpans, hiddenEventCounts } = useMemo(
    () => buildEventSpans(days, localEventList, monthStart, monthEnd, offset),
    [days, localEventList, monthStart, monthEnd, offset],
  );

  // 화면에서 숨겨진 인쇄 시트를 화면 밖에 잠깐 펼쳐 PNG로 캡처한다.
  const downloadImage = async () => {
    const sheet = document.querySelector(".print-sheet");
    if (!sheet) return;
    const { toPng } = await import("html-to-image");
    sheet.classList.add("is-capturing");
    try {
      const dataUrl = await toPng(sheet, {
        backgroundColor: "#ffffff",
        pixelRatio: 2,
        // 복제본에는 화면 밖 위치를 빼야 이미지 안에 그려진다.
        style: { position: "static", left: "0" },
      });
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = `${activeView === "duty" ? dutyPrintTitle : schedulePrintTitle}.png`;
      link.click();
    } catch {
      alert("이미지를 만들지 못했습니다. 다시 시도해 주세요.");
    } finally {
      sheet.classList.remove("is-capturing");
    }
  };

  const openAdd = (date) => {
    const d = date || todayKey();
    setModal({ type: "행사", title: "", start_date: d, end_date: d });
  };
  const openEdit = (ev) => {
    const full = localEventList.find((e) => e.id === ev.id);
    if (!full) return;
    setModal({
      id: full.id,
      type: full.type,
      title: full.title,
      start_date: full.start_date,
      end_date: full.end_date,
    });
  };
  const openEditFromDayModal = (ev) => {
    setDayEventsModal(null);
    openEdit(ev);
  };
  const openDayEvents = (dateKey) => {
    const day = days.find((d) => d.key === dateKey);
    if (day) setDayEventsModal(day);
  };
  // 모바일에서는 좁은 이벤트 바를 탭하기 어려우니 날짜 바텀시트를 먼저 보여주고,
  // PC에서는 바로 상세 모달로 연결한다. app/globals.css의 720px 분기와 맞춘다.
  const MOBILE_BREAKPOINT = 720;
  const handleEventSpanClick = (ev) => {
    if (typeof window !== "undefined" && window.innerWidth <= MOBILE_BREAKPOINT) {
      openDayEvents(ev.dateKey);
    } else {
      openEdit(ev);
    }
  };
  const changeView = (view) => {
    setActiveView(view);
    window.localStorage.setItem(VIEW_STORAGE_KEY, view);
  };
  const persistCurrentView = () => {
    window.localStorage.setItem(VIEW_STORAGE_KEY, activeView);
  };
  const upsertLocalEvent = (event) => {
    setLocalEventList((current) =>
      sortEvents([...current.filter((item) => item.id !== event.id), event]),
    );
    setDayEventsModal(null);
  };
  const removeLocalEvent = (id) => {
    setLocalEventList((current) => current.filter((event) => event.id !== id));
    setDayEventsModal(null);
  };
  // 숨겨진 트리거: '당직표' 탭을 800ms 이상 길게 누르면 PIN 입력 모달을 연다.
  // 모바일 대응: 포인터 캡처로 손가락 미세 이동 시 pointerleave 오취소를 막고,
  // 일정 거리 이상 움직이면(스크롤 의도) 취소한다. pointerleave에는 의존하지 않는다.
  const DUTY_LONG_PRESS_MS = 800;
  const DUTY_MOVE_TOLERANCE = 10; // px
  const startDutyPress = (e) => {
    if (editable) return; // 이미 편집 중이면 잠금 버튼으로 처리
    clearTimeout(dutyPressTimerRef.current);
    dutyPressOriginRef.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // 캡처 미지원 환경은 무시 (타이머만으로 동작)
    }
    dutyPressTimerRef.current = setTimeout(() => {
      setPinPrompting(true);
    }, DUTY_LONG_PRESS_MS);
  };
  const moveDutyPress = (e) => {
    const origin = dutyPressOriginRef.current;
    if (!origin) return;
    if (
      Math.abs(e.clientX - origin.x) > DUTY_MOVE_TOLERANCE ||
      Math.abs(e.clientY - origin.y) > DUTY_MOVE_TOLERANCE
    ) {
      cancelDutyPress();
    }
  };
  const cancelDutyPress = () => {
    clearTimeout(dutyPressTimerRef.current);
    dutyPressOriginRef.current = null;
  };
  const openDutyEdit = (day) => {
    if (!editable) return;
    setDutyModal(day);
  };
  const applyDutySave = (date, dayAssignments) => {
    setLocalAssignments((current) => ({ ...current, [date]: dayAssignments }));
  };
  const handleLogoClick = () => {
    logoClickCountRef.current += 1;
    clearTimeout(logoClickTimerRef.current);
    if (logoClickCountRef.current >= LOGO_EASTER_EGG_CLICKS) {
      logoClickCountRef.current = 0;
      router.push("/stats");
      return;
    }
    logoClickTimerRef.current = setTimeout(() => {
      logoClickCountRef.current = 0;
    }, LOGO_EASTER_EGG_WINDOW_MS);
  };

  // 모바일 스와이프로 월 이동. 가로 이동이 세로보다 뚜렷하고 임계값을 넘을 때만 전환한다.
  // 왼쪽 스와이프 → 다음 달, 오른쪽 스와이프 → 이전 달. (인접 월은 이미 prefetch됨)
  const SWIPE_MIN_X = 60; // px, 이 미만은 탭/미세 이동으로 간주
  const SWIPE_MAX_Y_RATIO = 0.8; // |dy| < |dx| * ratio 여야 가로 스와이프로 인정(세로 스크롤 보호)
  const swipeRef = useRef(null);
  const isAnyModalOpen = () =>
    Boolean(modal || dutyModal || dayEventsModal || pinPrompting);
  const onCalendarTouchStart = (e) => {
    // 멀티터치(핀치 줌 등)나 모달 열림 중에는 스와이프를 무시한다.
    if (e.touches.length !== 1 || isAnyModalOpen()) {
      swipeRef.current = null;
      return;
    }
    const touch = e.touches[0];
    swipeRef.current = { x: touch.clientX, y: touch.clientY };
  };
  const onCalendarTouchEnd = (e) => {
    const origin = swipeRef.current;
    swipeRef.current = null;
    if (!origin || isAnyModalOpen()) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - origin.x;
    const dy = touch.clientY - origin.y;
    if (Math.abs(dx) < SWIPE_MIN_X) return; // 이동 거리 부족
    if (Math.abs(dy) > Math.abs(dx) * SWIPE_MAX_Y_RATIO) return; // 세로 스크롤 의도
    persistCurrentView();
    router.push(`/${dx < 0 ? nextMonth : prevMonth}`);
  };

  return (
    <>
      {/* 12월 페이지에만 가벼운 크리스마스 테마 (globals.css의 .is-xmas) */}
      <div className={monthIndex === 11 ? "app-shell is-xmas" : "app-shell"}>
        {monthIndex === 11 && <ChristmasSnowfall />}
        <header className="topbar">
          <Image
            className="brand-logo"
            src="/assets/ieum-kindergarten.png"
            alt="이음어린이집"
            width={968}
            height={210}
            priority
            onClick={handleLogoClick}
          />
          <nav className="month-switch" aria-label="월 이동">
            <Link
              className="month-switch-arrow"
              href={`/${prevMonth}`}
              aria-label="이전 달"
              onClick={persistCurrentView}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path
                  d="M15 5l-7 7 7 7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </Link>
            <span className="month-switch-label" aria-current="page">
              <small>{year}년</small>
              <strong>{monthIndex + 1}월</strong>
            </span>
            <Link
              className="month-switch-arrow"
              href={`/${nextMonth}`}
              aria-label="다음 달"
              onClick={persistCurrentView}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path
                  d="M9 5l7 7-7 7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </Link>
          </nav>
        </header>

        <main
          className="layout"
          onTouchStart={onCalendarTouchStart}
          onTouchEnd={onCalendarTouchEnd}
        >
          <section className="calendar-panel" aria-label="월간 캘린더">
            <div className="calendar-toolbar">
              <div className="toolbar-left">
                <div className="calendar-tabs" role="tablist" aria-label="캘린더 종류">
                  {["duty", "events"].map((view) => {
                    const isActive = activeView === view;
                    const dutyPressHandlers =
                      view === "duty"
                        ? {
                            onPointerDown: startDutyPress,
                            onPointerMove: moveDutyPress,
                            onPointerUp: cancelDutyPress,
                            onPointerCancel: cancelDutyPress,
                            onContextMenu: (e) => e.preventDefault(),
                          }
                        : {};

                    return (
                      <button
                        className={`tab-button${isActive ? " is-active" : ""}`}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        data-view={view}
                        key={view}
                        onClick={() => changeView(view)}
                        {...dutyPressHandlers}
                      >
                        {view === "duty" ? "당직표" : "일정표"}
                      </button>
                    );
                  })}
                </div>
                <button
                  className="print-button"
                  type="button"
                  onClick={downloadImage}
                  aria-label="이미지 다운로드"
                  title="이미지 다운로드"
                >
                  <svg className="print-button-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14" />
                  </svg>
                  <span className="print-button-label">이미지 다운로드</span>
                </button>
                {activeView === "duty" ? (
                  <LockControl
                    editable={editable}
                    onEditableChange={handleEditableChange}
                    prompting={pinPrompting}
                    onPromptingChange={setPinPrompting}
                  />
                ) : null}
              </div>
              {activeView === "duty" ? (
                <div className="legend" aria-label="범례">
                  {monthDutySlots.map((slot) => (
                    <span className={`legend-item ${slot.className}`} key={slot.name}>
                      <i className="legend-dot" />
                      <strong>{slot.name}</strong>
                      <small>{slot.time}</small>
                      {slot.note ? <em>{slot.note}</em> : null}
                    </span>
                  ))}
                </div>
              ) : (
                <button className="event-add-btn" type="button" onClick={() => openAdd()}>
                  ＋ 일정 추가
                </button>
              )}
            </div>
            <div className="weekdays" aria-hidden="true">
              {weekdayLabels.map((weekday) => (
                <span key={weekday}>{weekday}</span>
              ))}
            </div>
            <div className={`calendar-grid${activeView === "events" ? " calendar-grid--events" : ""}`}>
              {Array.from({ length: offset }, (_, index) => (
                <div
                  className="day-card is-empty"
                  key={`empty-${index}`}
                  style={{ gridColumn: index + 1, gridRow: 1 }}
                />
              ))}
              {days.map((day) => {
                const { row, col } = calendarPosition(offset, day.day);

                return (
                  <DayCard
                    activeView={activeView}
                    day={day}
                    dutyEditable={editable}
                    hiddenEventCount={hiddenEventCounts[day.key] || 0}
                    isToday={day.key === todayDateKey}
                    key={day.key}
                    onDayClick={openAdd}
                    onDutyClick={openDutyEdit}
                    onMoreClick={setDayEventsModal}
                    style={{ gridColumn: col, gridRow: row }}
                  />
                );
              })}
              {Array.from({ length: trailingEmptyCount }, (_, index) => {
                const position = offset + days.length + index;
                const row = Math.floor(position / 7) + 1;
                const col = (position % 7) + 1;

                return (
                  <div
                    className="day-card is-empty"
                    key={`trailing-empty-${index}`}
                    style={{ gridColumn: col, gridRow: row }}
                  />
                );
              })}
              {activeView === "events"
                ? eventSpans.map((event) =>
                    event.kind === "holiday" ? (
                      <div
                        className="event-span event-type-holiday"
                        key={event.key}
                        aria-label={`공휴일 ${event.title}`}
                        style={{
                          gridColumn: `${event.startCol} / ${event.endCol + 1}`,
                          gridRow: event.row,
                        }}
                        data-lane={event.lane}
                        title={event.title}
                      >
                        {event.title}
                      </div>
                    ) : (
                      <button
                        className={`event-span event-type-${TYPE_SLUG[event.type] || "etc"}`}
                        key={event.key}
                        type="button"
                        aria-label={eventAriaLabel(event)}
                        style={{
                          gridColumn: `${event.startCol} / ${event.endCol + 1}`,
                          gridRow: event.row,
                        }}
                        data-lane={event.lane}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEventSpanClick(event);
                        }}
                        title="클릭해서 일정 확인"
                      >
                        <EventLabel event={event} />
                      </button>
                    ),
                  )
                : null}
            </div>
            {activeView === "events" ? <EventCategoryLegend /> : null}
          </section>
        </main>
      </div>

      {modal ? (
        <EventModal
          initial={modal}
          onClose={() => setModal(null)}
          onDeleted={removeLocalEvent}
          onSaved={upsertLocalEvent}
        />
      ) : null}
      {dayEventsModal ? (
        <DayEventsModal
          day={dayEventsModal}
          onClose={() => setDayEventsModal(null)}
          onEventClick={openEditFromDayModal}
          onAddClick={() => {
            const key = dayEventsModal.key;
            setDayEventsModal(null);
            openAdd(key);
          }}
        />
      ) : null}
      {dutyModal ? (
        <DutyModal
          day={dutyModal}
          staffList={staffList}
          onClose={() => setDutyModal(null)}
          onSaved={applyDutySave}
        />
      ) : null}

      {activeView === "duty" ? (
        <PrintSheet
          weeks={weeks}
          earlyLeave={earlyLeave}
          meetingDays={meetingDays}
          title={dutyPrintTitle}
          monthStart={monthStart}
        />
      ) : (
        <SchedulePrintSheet days={days} offset={offset} title={schedulePrintTitle} />
      )}
    </>
  );
}
