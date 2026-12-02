import { APP_CONFIG } from "./config.js";
export function initTimeline(onChange) {
    const input = document.querySelector("#yearInput");
    const display = document.querySelector("#yearDisplay");
    const previousButton = document.querySelector("#previousYearButton");
    const nextButton = document.querySelector("#nextYearButton");
    const playButton = document.querySelector("#playTimelineButton");
    let year = APP_CONFIG.timeline.initialYear;
    let timer = null;
    function update() {
        input.value = year;
        display.textContent = `${year}年`;
        onChange(year);
    }
    function setYear(nextYear) {
        year = Math.max(
            APP_CONFIG.timeline.minYear,
            Math.min(APP_CONFIG.timeline.maxYear, Number(nextYear))
        );
        update();
    }
    function stop() {
        if (timer !== null) {
            clearInterval(timer);
            timer = null;
        }
        playButton.textContent = "▶ 再生";
    }
    function togglePlayback() {
        if (timer !== null) {
            stop();
            return;
        }
        playButton.textContent = "Ⅱ 停止";
        timer = setInterval(() => {
            if (year >= APP_CONFIG.timeline.maxYear) {
                stop();
                return;
            }
            setYear(year + 1);
        }, APP_CONFIG.timeline.playbackInterval);
    }
    input.addEventListener("input", () => {
        stop();
        setYear(input.value);
    });
    previousButton.addEventListener("click", () => {
        stop();
        setYear(year - 1);
    });
    nextButton.addEventListener("click", () => {
        stop();
        setYear(year + 1);
    });
    playButton.addEventListener("click", togglePlayback);
    update();
    return {
        getYear: () => year,
        setYear,
        stop
    };
}