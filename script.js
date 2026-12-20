// =====================================================
// SMART MOOD APP - DIRECT SLIDE FLOW (NO OTP SIGN-IN)
// Requires Supabase JS v2 loaded before this file.
// =====================================================

const SUPABASE_URL = "https://fyfhuyrphfkxsqqhpdum.supabase.co";
const SUPABASE_KEY = "sb_publishable_d2Hnkk01UXvYxIi3Xw9IUA_vFZ4DKC9";

const moodDB = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let currentAuthUser = null;
let lockedEmailRecord = null;

// -----------------------------
// SMALL HELPERS
// -----------------------------
function calculateAgeFromDate(dateString) {
    if (!dateString) return NaN;

    const birth = new Date(dateString + "T00:00:00");
    if (Number.isNaN(birth.getTime())) return NaN;

    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();

    if (
        today.getMonth() < birth.getMonth() ||
        (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())
    ) {
        age--;
    }

    return age;
}

function formatBirthdayForInput(rawBirthday) {
    if (!rawBirthday) return "";
    return String(rawBirthday).slice(0, 10);
}

function normalizeEmail(value) {
    return String(value || "").trim().toLowerCase();
}

function showAuthError(prefix, error) {
    console.error(prefix, {
        name: error?.name,
        code: error?.code,
        message: error?.message,
        details: error?.details,
        hint: error?.hint,
        status: error?.status
    });
}

function setSlide1State(profileLocked = false) {
    const nameInput = document.getElementById("nameInput");
    const emailInput = document.getElementById("emailInput");
    const dobInput = document.getElementById("birthdayInput");
    const changeButton = document.getElementById("changeAccountBtn");

    if (nameInput) nameInput.disabled = profileLocked;
    if (dobInput) dobInput.disabled = profileLocked;
    if (emailInput) emailInput.disabled = false;

    if (changeButton) {
        changeButton.hidden = true;
    }
}

function clearSlide2Profile() {
    document.querySelectorAll('input[name="gender"], input[name="type"]').forEach((el) => {
        el.checked = false;
    });

    const jobSelect = document.getElementById("job");
    if (jobSelect) jobSelect.selectedIndex = 0;

    const moodSelect = document.getElementById("mood");
    if (moodSelect) {
        moodSelect.value = "";
        if (moodSelect.value !== "") moodSelect.selectedIndex = -1;
    }
}

function setSlide2Locked(locked) {
    document.querySelectorAll('input[name="gender"], input[name="type"]').forEach((el) => {
        el.disabled = locked;
    });

    const jobSelect = document.getElementById("job");
    if (jobSelect) {
        const selectedType = document.querySelector('input[name="type"]:checked')?.value;
        jobSelect.disabled = locked || selectedType !== "worker";
    }
}

function applySlide2Record(savedUser) {
    if (!savedUser) {
        clearSlide2Profile();
        setSlide2Locked(false);
        return false;
    }

    const savedGender = String(savedUser.gender || "").trim().toLowerCase();
    const savedType = String(savedUser.user_type || "").trim().toLowerCase();

    const genderRadio = document.querySelector(
        `input[name="gender"][value="${savedGender}"]`
    );
    const typeRadio = document.querySelector(
        `input[name="type"][value="${savedType}"]`
    );

    if (!genderRadio || !typeRadio) {
        clearSlide2Profile();
        setSlide2Locked(false);
        return false;
    }

    genderRadio.checked = true;
    typeRadio.checked = true;

    const moodSelect = document.getElementById("mood");
    if (moodSelect) {
        moodSelect.value = "";
        if (moodSelect.value !== "") moodSelect.selectedIndex = -1;
    }

    const jobSelect = document.getElementById("job");
    if (jobSelect) {
        if (savedType === "worker" && savedUser.occupation) {
            const occupation = String(savedUser.occupation).trim();
            const matchingOption = Array.from(jobSelect.options).find((option) =>
                option.value.trim() === occupation || option.text.trim() === occupation
            );
            if (matchingOption) jobSelect.value = matchingOption.value;
        } else if (savedType === "student") {
            jobSelect.selectedIndex = 0;
        }
    }

    setSlide2Locked(true);
    return true;
}

// -----------------------------
// OPTIONAL PROFILE LOOKUP BY EMAIL
// -----------------------------
async function lookupUserByEmail(email) {
    const normalized = normalizeEmail(email);
    if (!normalized) return null;

    const { data, error } = await moodDB
        .from("mood_submissions")
        .select("id, user_id, name, email, birthday, dob, age, gender, user_type, occupation, mood")
        .eq("email", normalized)
        .order("id", { ascending: false })
        .limit(1);

    if (error) {
        showAuthError("SUPABASE PROFILE READ FAILED:", error);
        return null;
    }

    if (!data || data.length === 0) {
        lockedEmailRecord = null;
        return null;
    }

    const rawRecord = data[0];
    const savedUser = {
        ...rawRecord,
        gender: String(rawRecord.gender || "").trim().toLowerCase(),
        user_type: String(rawRecord.user_type || "").trim().toLowerCase()
    };

    lockedEmailRecord = savedUser;

    const nameInput = document.getElementById("nameInput");
    const dobInput = document.getElementById("birthdayInput");
    const formattedDob = formatBirthdayForInput(savedUser.birthday || savedUser.dob);

    if (nameInput && !nameInput.value.trim()) nameInput.value = savedUser.name || "";
    if (dobInput && !dobInput.value) dobInput.value = formattedDob;

    return savedUser;
}

// -----------------------------
// CHANGE ACCOUNT / RESET FORM
// -----------------------------
async function changeAccount() {
    currentAuthUser = null;
    lockedEmailRecord = null;
    localStorage.removeItem("mood_pending_email");

    const nameInput = document.getElementById("nameInput");
    const emailInput = document.getElementById("emailInput");
    const dobInput = document.getElementById("birthdayInput");

    if (nameInput) nameInput.value = "";
    if (emailInput) emailInput.value = "";
    if (dobInput) dobInput.value = "";

    setSlide1State(false);
    clearSlide2Profile();
    setSlide2Locked(false);

    document.getElementById("slide2")?.classList.remove("active");
    document.getElementById("slide3")?.classList.remove("active");
    document.getElementById("slide1")?.classList.add("active");

    if (emailInput) emailInput.focus();
}

// -----------------------------
// NEXT BUTTON / SLIDE 1 -> SLIDE 2
// -----------------------------
async function nextSlide() {
    const emailInput = document.getElementById("emailInput");
    const nameInput = document.getElementById("nameInput");
    const dobInput = document.getElementById("birthdayInput");

    const email = normalizeEmail(emailInput?.value);
    const emailCheck = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!email || !emailCheck.test(email)) {
        alert("Please enter a valid email address.");
        return;
    }

    const name = String(nameInput?.value || "").trim();
    const dob = String(dobInput?.value || "");

    if (!name || !dob) {
        alert("Please enter your name and birthday.");
        return;
    }

    const age = calculateAgeFromDate(dob);
    if (!Number.isFinite(age) || age < 13 || age > 75) {
        alert("Age must be 13 or above and 75 or below.");
        return;
    }

    let ageDescription = "";
    if (age < 21) ageDescription = "a teenager";
    else if (age < 35) ageDescription = "young";
    else if (age < 55) ageDescription = "middle-age";
    else ageDescription = "old";

    let firstName = name.split(" ")[0];
    firstName = firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase();

    document.getElementById("welcomeText").innerText = "Hi " + firstName + " !";
    document.getElementById("ageText").innerText =
        "ohh... you are " + ageDescription + " ( " + age + " years old ! )";

    const savedUser = await lookupUserByEmail(email);
    const isReturning = Boolean(savedUser && applySlide2Record(savedUser));

    if (!isReturning) {
        setSlide2Locked(false);
        document.getElementById("fillText").innerText =
            "If you want to upgrade, Please fill these blanks " + firstName + "....";
    } else {
        document.getElementById("fillText").innerText =
            "Welcome back " + firstName + "! Your details are loaded — just select your Mood.";
    }

    document.getElementById("slide1").classList.remove("active");
    document.getElementById("slide2").classList.add("active");

    if (isReturning) document.getElementById("mood")?.focus();
}

// -----------------------------
// SAVE MOOD SUBMISSION
// -----------------------------
async function saveToDatabase() {
    try {
        const email = normalizeEmail(document.getElementById("emailInput")?.value);
        const gender = document.querySelector('input[name="gender"]:checked')?.value;
        const type = document.querySelector('input[name="type"]:checked')?.value;
        const mood = document.getElementById("mood")?.value;
        const birthday = document.getElementById("birthdayInput")?.value;
        const name = String(document.getElementById("nameInput")?.value || "").trim();

        if (!gender || !type) {
            alert("Please select your gender and type.");
            return;
        }
        if (!mood) {
            alert("Please select your mood.");
            return;
        }
        if (!name || !email || !birthday) {
            alert("Your profile details are incomplete. Please check Slide 1.");
            return;
        }

        const userData = {
            user_id: currentAuthUser?.id || null,
            name,
            email,
            birthday,
            age: calculateAgeFromDate(birthday),
            gender,
            user_type: type,
            occupation: type === "student"
                ? "Student"
                : document.getElementById("job").value,
            mood
        };

        console.log("DATABASE PAYLOAD:", userData);

        const { error } = await moodDB
            .from("mood_submissions")
            .insert([userData]);

        if (error) throw error;

        console.log("Successfully saved mood submission for:", userData.email);
        showResult();
    } catch (error) {
        showAuthError("DATABASE INSERT FAILED:", error);
        alert(
            "Your mood could not be saved. Check the browser Console and your Supabase INSERT policy. Error: " +
            (error.message || "Unknown error")
        );
    }
}

// -----------------------------
// PAGE STARTUP
// -----------------------------
window.addEventListener("DOMContentLoaded", async () => {
    const video = document.getElementById("bv");
    if (video) {
        const startVideo = () => {
            video.playbackRate = 0.7;
            video.play().catch(() => {});
        };

        if (video.readyState >= 2) startVideo();
        else video.addEventListener("loadeddata", startVideo, { once: true });
    }

    const emailInput = document.getElementById("emailInput");
    const pendingEmail = localStorage.getItem("mood_pending_email");
    if (emailInput && pendingEmail) emailInput.value = pendingEmail;

    setSlide1State(false);
    toggleJob();
});

function toggleJob() {
    const job = document.getElementById("job");
    const type = document.querySelector('input[name="type"]:checked')?.value;
    if (job) job.disabled = type !== "worker";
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
    if (!mood) {
        alert("Please select your mood.");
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
    }).catch((error) => {
        console.error("EmailJS send failed:", error);
    });
}
