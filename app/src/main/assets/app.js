(function () {
    "use strict";

    const pages = document.querySelectorAll(".page");
    const navigationButtons = document.querySelectorAll("[data-page]");

    function showPage(pageName) {
        const target = document.getElementById(pageName);
        if (!target) return;

        pages.forEach(page => {
            page.classList.toggle("active", page.id === pageName);
        });

        document.querySelectorAll(".nav-item").forEach(button => {
            button.classList.toggle(
                "active",
                button.dataset.page === pageName
            );
        });

        document.getElementById("app-content").scrollTo({
            top: 0,
            behavior: "instant"
        });
    }

    navigationButtons.forEach(button => {
        button.addEventListener("click", () => {
            showPage(button.dataset.page);
        });
    });

    window.HamrahUI = {
        showPage
    };
})();
