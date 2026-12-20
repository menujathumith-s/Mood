// Database connection
const SUPABASE_URL = "https://fyfhuyrphfkxsqqhpdum.supabase.co";
const SUPABASE_KEY = "sb_publishable_d2Hnkk01UXvYxIi3Xw9IUA_vFZ4DKC9";

const moodDB = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);

let lockedEmailRecord = null;
let lastLookupEmail = "";

function calculateAgeFromDate(dateString) {
    const birth = new Date(dateString + "T00:00:00");
    const today = new Date();

    let age = today.getFullYear() - birth.getFullYear();

    if (
        today.getMonth() < birth.getMonth() ||
        (
            today.getMonth() === birth.getMonth() &&
            today.getDate() < birth.getDate()
        )
    ) {
        age--;
    }

    return age;
}

function formatBirthdayForInput(rawBirthday) {
    if (!rawBirthday) return "";
    return String(rawBirthday).slice(0, 10);
}

function setSlide1Locked(locked, lockDob = locked) {
    const nameInput = document.getElementById("nameInput");
    const dobInput = document.getElementById("birthdayInput");

    if (nameInput) nameInput.disabled = locked;
    if (dobInput) dobInput.disabled = lockDob;
}

function setSlide2Locked(locked) {
    document.querySelectorAll('input[name="gender"], input[name="type"]').forEach((el) => {
        el.disabled = locked;
    });

    const jobSelect = document.getElementById("job");
    if (!jobSelect) return;

    if (locked) {
        jobSelect.disabled = true;
    } else {
        toggleJob();
    }
}

function clearSlide2Selection() {
    document.querySelectorAll('input[name="gender"], input[name="type"]').forEach((el) => {
        el.checked = false;
    });

    const jobSelect = document.getElementById("job");
    if (jobSelect) jobSelect.selectedIndex = 0;

    const moodSelect = document.getElementById("mood");
    if (moodSelect) moodSelect.value = "";

    setSlide2Locked(false);
}

function applySlide2Record(savedUser) {
    // A returning user must already have both saved profile selections.
    if (!savedUser || !savedUser.gender || !savedUser.user_type) {
        clearSlide2Selection();
        return false;
    }

    const genderRadio = document.querySelector(
        `input[name="gender"][value="${savedUser.gender}"]`
    );
    const typeRadio = document.querySelector(
        `input[name="type"][value="${savedUser.user_type}"]`
    );

    if (genderRadio) genderRadio.checked = true;
    if (typeRadio) typeRadio.checked = true;

    const jobSelect = document.getElementById("job");
    if (jobSelect) {
        if (savedUser.user_type === "worker" && savedUser.occupation) {
            jobSelect.value = savedUser.occupation;
        } else if (savedUser.user_type === "student") {
            jobSelect.selectedIndex = 0;
        }
    }

    // Lock saved profile details. The mood selector stays enabled.
    setSlide2Locked(true);
    return Boolean(genderRadio && typeRadio);
}

async function lookupUserByEmail(rawEmail, options = {}) {
    const { forceFresh = false } = options;
    const email = (rawEmail || "").trim().toLowerCase();
    const emailCheck = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailCheck.test(email)) {
        const hadSavedProfile = Boolean(lockedEmailRecord);
        lockedEmailRecord = null;
        lastLookupEmail = "";
        if (hadSavedProfile) {
            const nameInput = document.getElementById("nameInput");
            const dobInput = document.getElementById("birthdayInput");
            if (nameInput) nameInput.value = "";
            if (dobInput) dobInput.value = "";
        }
        setSlide1Locked(false, false);
        clearSlide2Selection();
        return null;
    }

    // Switching from a previously loaded account clears its old form data.
    if (lastLookupEmail && lastLookupEmail !== email && lockedEmailRecord) {
        const nameInput = document.getElementById("nameInput");
        const dobInput = document.getElementById("birthdayInput");
        if (nameInput) nameInput.value = "";
        if (dobInput) dobInput.value = "";
        lockedEmailRecord = null;
        setSlide1Locked(false, false);
        clearSlide2Selection();
    }

    if (!forceFresh && lockedEmailRecord && lastLookupEmail === email) {
        return lockedEmailRecord;
    }

    try {
        let { data, error } = await moodDB
            .from("mood_submissions")
            .select("*")
            .ilike("email", email)
            .order("id", { ascending: false })
            .limit(1);

        if (error) {
            console.warn("Ordered lookup failed, retrying without order:", error.message);
            ({ data, error } = await moodDB
                .from("mood_submissions")
                .select("*")
                .ilike("email", email)
                .limit(1));
        }

        if (error) {
            console.error("Supabase select error:", error);
            lockedEmailRecord = null;
            lastLookupEmail = "";
            setSlide1Locked(false, false);
            clearSlide2Selection();
            return null;
        }

        if (!data || data.length === 0) {
            lockedEmailRecord = null;
            lastLookupEmail = email;
            setSlide1Locked(false, false);
            clearSlide2Selection();
            return null;
        }

        const rawRecord = data[0];
        const savedUser = {
            ...rawRecord,
            gender: (rawRecord.gender || "").trim().toLowerCase(),
            user_type: (rawRecord.user_type || "").trim().toLowerCase()
        };

        lockedEmailRecord = savedUser;
        lastLookupEmail = email;

        const nameInput = document.getElementById("nameInput");
        const dobInput = document.getElementById("birthdayInput");

        if (savedUser.name && nameInput) {
            nameInput.value = savedUser.name;
        }

        const formattedDob = formatBirthdayForInput(savedUser.birthday || savedUser.dob);
        if (formattedDob && dobInput) {
            dobInput.value = formattedDob;
            setSlide1Locked(true, true);
        } else {
            setSlide1Locked(Boolean(savedUser.name), false);
        }

        return savedUser;
    } catch (err) {
        console.error("Email lookup failed:", err);
        lockedEmailRecord = null;
        lastLookupEmail = "";
        setSlide1Locked(false, false);
        clearSlide2Selection();
        return null;
    }
}


async function autoFillFromEmail(email) {
    const normalizedEmail = (email || "").trim().toLowerCase();
    const savedUser =
        (lockedEmailRecord && lastLookupEmail === normalizedEmail)
            ? lockedEmailRecord
            : await lookupUserByEmail(normalizedEmail);

    return applySlide2Record(savedUser);
}

async function saveToDatabase() {
    console.log("Submit button clicked!");

    try {
        const email = document.getElementById("emailInput").value.trim().toLowerCase();
        const savedUser = (lockedEmailRecord && lastLookupEmail === email)
            ? lockedEmailRecord
            : null;

        const gender = savedUser?.gender || document.querySelector(
            'input[name="gender"]:checked'
        )?.value;

        const type = savedUser?.user_type || document.querySelector(
            'input[name="type"]:checked'
        )?.value;

        const birthday = formatBirthdayForInput(
            savedUser?.birthday || savedUser?.dob || document.getElementById("birthdayInput").value
        );
        const mood = document.getElementById("mood").value;

        if (!email || !gender || !type || !birthday || !mood) {
            alert("Please complete the required selections, including your mood.");
            return;
        }

        const userData = {
            name: savedUser?.name || document.getElementById("nameInput").value.trim(),
            email: email,
            birthday: birthday,
            age: calculateAgeFromDate(birthday),
            gender: gender,
            user_type: type,
            occupation: type === "student"
                ? "Student"
                : (savedUser?.occupation || document.getElementById("job").value),
            mood: mood
        };

        const { error } = await moodDB
            .from("mood_submissions")
            .insert([userData]);

        if (error) throw error;

        showResult();
    } catch (error) {
        console.error("Database error:", error);
        alert("Could not save your mood. Please try again.");
    }
}

async function nextSlide() {
    const emailInput = document.getElementById("emailInput");
    const nameInput = document.getElementById("nameInput");
    const dobInput = document.getElementById("birthdayInput");

    const email = emailInput.value.trim().toLowerCase();
    const emailCheck = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!email || !emailCheck.test(email)) {
        alert("Invalid email");
        return;
    }

    // Fetch the latest saved row when the user clicks Continue.
    const savedUser = await lookupUserByEmail(email, { forceFresh: true });

    const name = nameInput.value.trim();
    const dob = dobInput.value;

    if (!name || !dob) {
        alert("Please fill all fields");
        return;
    }

    const age = calculateAgeFromDate(dob);
    if (age < 13 || age > 75) {
        alert("Age must be 13 or above and 75 or below");
        return;
    }

    let firstName = name.split(" ")[0];
    firstName = firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase();

    document.getElementById("welcomeText").innerText = "Hi " + firstName + " !";
    document.getElementById("ageText").innerText = "ohh... you are " +
        (age < 21 ? "a teenager" : age < 35 ? "young" : age < 55 ? "middle-age" : "old") +
        " ( " + age + " years old ! )";

    const savedDob = formatBirthdayForInput(savedUser?.birthday || savedUser?.dob);
    const hasRequiredFields = Boolean(savedUser?.gender && savedUser?.user_type);
    const dobMatches = !savedDob || savedDob === dob;
    const isReturning = Boolean(savedUser && hasRequiredFields && dobMatches);

    if (isReturning) {
        applySlide2Record(savedUser);
        document.getElementById("fillText").innerText =
            "Welcome back " + firstName + "! Your details are locked — just select your Mood.";
    } else {
        clearSlide2Selection();
        document.getElementById("fillText").innerText =
            "If you want to upgrade, Please fill these blanks " + firstName + "....";
    }

    // Always require a fresh mood selection for this visit.
    const moodSelect = document.getElementById("mood");
    if (moodSelect) moodSelect.value = "";

    document.getElementById("slide1").classList.remove("active");
    document.getElementById("slide2").classList.add("active");

    if (isReturning && moodSelect) moodSelect.focus();
}

window.addEventListener("DOMContentLoaded", () => {
    const video = document.getElementById("bv");
    if (video) {
        const startVideo = () => {
            video.playbackRate = 0.7;
            video.play().catch(() => {});
        };
        if (video.readyState >= 2) {
            startVideo();
        } else {
            video.addEventListener("loadeddata", startVideo, { once: true });
        }
    }

    const emailInput = document.getElementById("emailInput");
    if (emailInput) {
        emailInput.addEventListener("blur", () => {
            lookupUserByEmail(emailInput.value);
        });
        emailInput.addEventListener("change", () => {
            lookupUserByEmail(emailInput.value);
        });
    }

    toggleJob();
});

function toggleJob() {
    const job = document.getElementById("job");
    const type = document.querySelector('input[name="type"]:checked')?.value;
    if (job) {
        job.disabled = (type !== "worker");
    }
}

function showResult() {
    const gender = document.querySelector('input[name="gender"]:checked')?.value;
    const type = document.querySelector('input[name="type"]:checked')?.value;
    const mood = document.getElementById("mood").value;
    const job = document.getElementById("job").value;

    if (!gender || !type) {
        alert("Select all options");
        return;
    }

    let suggestion = "";
    let bg = "";
    let jobs = "";

    if (mood === "Happy😃") {
        if (gender === "male") {
            suggestion = "Go outside and enjoy nature 🌳";
            bg = "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee";
            const sound = document.getElementById("slideha");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        } else {
            suggestion = "Listen to the music and create a dance";
            bg = "https://images.unsplash.com/photo-1586500036706-41963de24d8b";
            const sound = document.getElementById("slidehaw");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        }
    } else if (mood === "Sad😥") {
        if (gender === "male") {
            suggestion = "Listen to music🎵 or watch a movie🎬";
            bg = "https://images.unsplash.com/photo-1492724441997-5dc865305da7";
            const sound = document.getElementById("slidesa");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        } else {
            suggestion = "Get comfort from close friends or someone u trust 🙏";
            bg = "https://images.unsplash.com/photo-1635777201262-dc3ee94989fe";
            const sound = document.getElementById("slidesaw");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        }
    } else if (mood === "Angry😡") {
        if (gender === "male") {
            suggestion = "Take deep breaths and relax 😌";
            bg = "https://images.unsplash.com/photo-1507525428034-b723cf961d3e";
            const sound = document.getElementById("slidean");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        } else {
            suggestion = "Get time to cool down and control yourself 😌";
            bg = "https://images.unsplash.com/photo-1767844075709-457613db5747";
            const sound = document.getElementById("slideanw");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        }
    } else if (mood === "Frustration😔") {
        if (gender === "male") {
            suggestion = "Forget past, live at present with fixing your mistakes 😎";
            bg = "https://wallpaperaccess.com/full/2859272.jpg";
            const sound = document.getElementById("slidefr");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        } else {
            suggestion = "Forget past, live at present with fixing your mistakes";
            bg = "https://wallpaperaccess.com/full/2859272.jpg";
            const sound = document.getElementById("slidefrw");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        }
    } else if (mood === "Thinking🤔") {
        if (gender === "male") {
            suggestion = "Think about new things not past 🙄";
            bg = "https://plus.unsplash.com/premium_photo-1719943510748-4b4354fbcf56";
            const sound = document.getElementById("slideth");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        } else {
            suggestion = "Think about new things not others 🧐";
            bg = "https://plus.unsplash.com/premium_photo-1719943510748-4b4354fbcf56";
            const sound = document.getElementById("slidethw");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        }
    } else if (mood === "Normal🙂") {
        if (gender === "male") {
            suggestion = "Do what your brain says 😏";
            bg = "https://images.unsplash.com/photo-1426604966848-d7adac402bff";
            const sound = document.getElementById("slideno");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        } else {
            suggestion = "Do what your brain says 🙂";
            bg = "https://images.unsplash.com/photo-1790939103749-dcae199a247d";
            const sound = document.getElementById("slidenow");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        }
    } else {
        if (gender === "male") {
            suggestion = "Take a rest and recharge 😴";
            bg = "https://images.unsplash.com/photo-1519681393784-d120267933ba";
            const sound = document.getElementById("slideti");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        } else {
            suggestion = "Take rest and recharge 😴";
            bg = "https://images.unsplash.com/photo-1519681393784-d120267933ba";
            const sound = document.getElementById("slidetiw");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        }
    }

    if (job === "Engineer⛏️") jobs = gender === "male" ? "👷" : "👷‍♀️";
    else if (job === "Doctor🩺") jobs = gender === "male" ? "🧑‍⚕️" : "👩‍⚕️";
    else if (job === "Businessman💸") jobs = gender === "male" ? "🧑‍💼" : "👩‍💼";
    else if (job === "Programmer💻") jobs = gender === "male" ? "🧑‍💻" : "👩‍💻";
    else if (job === "Scientist🌄") jobs = gender === "male" ? "🧑‍🔬" : "👩‍🔬";
    else if (job === "Musician🎶") jobs = gender === "male" ? "🎛️🎸" : "🎙️🎻";
    else jobs = "";

    if (type === "student") {
        suggestion += "\n\tAlso focus on your studies 📚";
    } else {
        suggestion += "\n\tAlso focus on your work " + jobs;
    }

    if (gender === "male") {
        suggestion += "\n \n     good luck bro 👊 !";
    } else {
        suggestion += "\n\n      good luck sis 🤙 !";
    }

    const name = document.getElementById("nameInput").value.trim();
    const parts = name.split(" ");
    let firstName = parts[0] || "";
    let lastName = parts[1] || "...";

    firstName = firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase();

    document.getElementById("resultTitle").innerText = "Hello " + firstName + " " + lastName;
    document.getElementById("resultText").innerText = suggestion;
    document.getElementById("slide3").style.backgroundImage = `url(${bg})`;

    document.getElementById("slide2").classList.remove("active");
    document.getElementById("slide3").classList.add("active");

    sendEmail(suggestion);
}

function sendEmail(suggestion) {
    const name = document.getElementById("nameInput").value.trim();
    const email = document.getElementById("emailInput").value.trim().toLowerCase();
    const message = suggestion || document.getElementById("resultText").innerText;

    if (!name || !email) {
        alert("Please fill all fields");
        return;
    }

    emailjs.send("service_eigjzqs", "template_nr2m2nb", {
        to_email: email,
        from_name: "Mo0d😎",
        message: message,
        name: name
    });
}
