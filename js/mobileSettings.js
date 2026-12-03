const openButton = document.querySelector("#openSettingsButton");
const closeButton = document.querySelector("#closeSettingsButton");
const backdrop = document.querySelector("#settingsBackdrop");

function setSettingsOpen(open, restoreFocus = true) {
    document.body.classList.toggle("settings-open", open);

    openButton.hidden = open;
    closeButton.hidden = !open;
    backdrop.hidden = !open;

    openButton.setAttribute("aria-expanded", String(open));

    if (!restoreFocus) return;

    if (open) {
        closeButton.focus({ preventScroll: true });
    } else {
        openButton.focus({ preventScroll: true });
    }
}

export function closeSettingsPanel() {
    if (document.body.classList.contains("settings-open")) {
        setSettingsOpen(false);
    }
}

document.querySelector("#routeStationList")?.addEventListener("click", event => {
    if (event.target instanceof Element &&
        event.target.closest(".route-station-button")) {
        closeSettingsPanel();
    }
}, true);

setSettingsOpen(false, false);

openButton.addEventListener("click", () => {
    setSettingsOpen(true);
});

closeButton.addEventListener("click", () => {
    setSettingsOpen(false);
});

backdrop.addEventListener("click", () => {
    setSettingsOpen(false);
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape" && document.body.classList.contains("settings-open")) {
        setSettingsOpen(false);
    }
});

window.matchMedia("(max-width: 700px)").addEventListener("change", event => {
    if (!event.matches && document.body.classList.contains("settings-open")) {
        setSettingsOpen(false, false);
    }
});