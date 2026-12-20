// =============================
// SUPABASE DATABASE CONNECTION
// =============================
const SUPABASE_URL = "https://fyfhuyrphfkxsqqhpdum.supabase.co";
const SUPABASE_KEY = "sb_publishable_d2Hnkk01UXvYxIi3Xw9IUA_vFZ4DKC9";

const moodDB = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

moodDB.auth.getSession().then(({ data, error }) => {
    console.log("========== AUTH CHECK ==========");
    console.log("User email:", data.session?.user?.email);
    console.log("User ID:", data.session?.user?.id);
    console.log("Session error:", error);

    if (!data.session) {
        console.error("NO ACTIVE LOGIN SESSION!");
    }
});

let lockedEmailRecord = null;
let lookupPromise = null;
let lookupPromiseEmail = "";

function calculateAgeFromDate(dateString) {
    const birth = new Date(dateString + "T00:00:00");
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

function setSlide1Locked(locked) {
    const nameInput = document.getElementById("nameInput");
    const emailInput = document.getElementById("emailInput");
    const dobInput = document.getElementById("birthdayInput");
    const changeButton = document.getElementById("changeAccountBtn");

    if (nameInput) nameInput.disabled = locked;
    if (emailInput) emailInput.disabled = locked;
    if (dobInput) dobInput.disabled = locked;
    if (changeButton) changeButton.hidden = !locked;
}

function clearSlide2Profile() {
    document.querySelectorAll('input[name="gender"], input[name="type"]').forEach((el) => {
        el.checked = false;
    });

    const jobSelect = document.getElementById("job");
    if (jobSelect) jobSelect.selectedIndex = 0;

    const moodSelect = document.getElementById("mood");
    if (moodSelect) moodSelect.selectedIndex = 0;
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

    // If the database record does not contain both values, let the user complete Slide 2.
    if (!genderRadio || !typeRadio) {
        clearSlide2Profile();
        setSlide2Locked(false);
        return false;
    }

    clearSlide2Profile();
    genderRadio.checked = true;
    typeRadio.checked = true;

    const jobSelect = document.getElementById("job");
    if (jobSelect) {
        if (savedType === "worker" && savedUser.occupation) {
            const occupation = String(savedUser.occupation).trim();
            const matchingOption = Array.from(jobSelect.options).find(
                (option) => option.value.trim() === occupation || option.text.trim() === occupation
            );
            if (matchingOption) jobSelect.value = matchingOption.value;
        } else if (savedType === "student") {
            jobSelect.selectedIndex = 0;
        }
    }

    setSlide2Locked(true);
    return true;
}

async function lookupUserByEmail(rawEmail) {
    const email = String(rawEmail || "").trim().toLowerCase();
    const emailCheck = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailCheck.test(email)) {
        lockedEmailRecord = null;
        setSlide1Locked(false);
        clearSlide2Profile();
        setSlide2Locked(false);
        return null;
    }

    // Reuse an in-progress lookup for the same email (blur + Next click).
    if (lookupPromise && lookupPromiseEmail === email) {
        return lookupPromise;
    }

    lookupPromiseEmail = email;
    const request = (async () => {
        const { data, error } = await moodDB
            .from("mood_submissions")
            .select("*")
            .eq("email", email)
            .order("id", { ascending: false })
            .limit(1);

        if (error) {
            console.error("SUPABASE ERROR:", {
            code: error.code,
            message: error.message,
            details: error.details,
            hint: error.hint
         });

    return null;
}

        // Ignore stale results if the account field has changed while the query was running.
        const currentEmail = String(document.getElementById("emailInput")?.value || "")
            .trim()
            .toLowerCase();
        if (currentEmail !== email) return null;

        if (!data || data.length === 0) {
            lockedEmailRecord = null;
            setSlide1Locked(false);
            clearSlide2Profile();
            setSlide2Locked(false);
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

        if (nameInput) nameInput.value = savedUser.name || "";
        if (dobInput) dobInput.value = formattedDob;

        // Lock all three identity fields for a recognized returning user.
        setSlide1Locked(Boolean(savedUser.name && formattedDob));
        return savedUser;
    })();

    lookupPromise = request;
    try {
        return await request;
    } finally {
        if (lookupPromise === request) {
            lookupPromise = null;
            lookupPromiseEmail = "";
        }
    }
}

function changeAccount() {
    lockedEmailRecord = null;
    setSlide1Locked(false);

    const nameInput = document.getElementById("nameInput");
    const emailInput = document.getElementById("emailInput");
    const dobInput = document.getElementById("birthdayInput");

    if (nameInput) nameInput.value = "";
    if (emailInput) emailInput.value = "";
    if (dobInput) dobInput.value = "";

    clearSlide2Profile();
    setSlide2Locked(false);
    emailInput?.focus();
}

async function nextSlide() {
    const emailInput = document.getElementById("emailInput");
    const nameInput = document.getElementById("nameInput");
    const dobInput = document.getElementById("birthdayInput");

    const email = String(emailInput?.value || "").trim().toLowerCase();
    const emailCheck = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!email || !emailCheck.test(email)) {
        alert("Please enter a valid email address.");
        return;
    }

    const { data: { user }, error: authError } =
    await moodDB.auth.getUser();

if (authError) {
    console.error(authError);
    return;
}

if (!user) {

    const { error } = await moodDB.auth.signInWithOtp({
        email: email,
        options: {
            emailRedirectTo: window.location.origin
        }
    });

    if (error) {
        console.error(error);
        alert(error.message);
        return;
    }

    alert("Check your email and click the sign-in link.");

    return;
}

    let savedUser;
    try {
        savedUser = await lookupUserByEmail(email);
    } catch (error) {
        alert("I couldn't check your saved profile. Check your internet connection and Supabase read permissions, then try again.");
        return;
    }

    // A returning user's name and birthday were filled by lookupUserByEmail.
    const name = String(nameInput?.value || "").trim();
    const dob = String(dobInput?.value || "");

    if (!name || !dob) {
        alert("Please fill in your name and birthday.");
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

    // THIS is the important missing step in the earlier code:
    // load and lock the saved gender, user type, and occupation on Slide 2.
    const isReturning = Boolean(
        savedUser && applySlide2Record(savedUser)
    );

    if (!isReturning) {
        setSlide2Locked(false);
        document.getElementById("fillText").innerText =
            "If you want to upgrade, Please fill these blanks " + firstName + "....";
    } else {
        document.getElementById("fillText").innerText =
            "Welcome back " + firstName + "! Your details are locked — just select your Mood.";
    }

    document.getElementById("slide1").classList.remove("active");
    document.getElementById("slide2").classList.add("active");

    if (isReturning) {
        document.getElementById("mood")?.focus();
    }
}

async function saveToDatabase() {

    const { data: { user }, error: authError } =
    await moodDB.auth.getUser();

    if (authError || !user) {
        console.error("Authentication required:", authError);
        alert("Please sign in first.");
        return;
     }
    
    const gender = document.querySelector('input[name="gender"]:checked')?.value;
    const type = document.querySelector('input[name="type"]:checked')?.value;
    const mood = document.getElementById("mood")?.value;

    if (!gender || !type) {
        alert("Please select your gender and type.");
        return;
    }
    if (!mood) {
        alert("Please select your mood.");
        return;
    }

    const birthday = document.getElementById("birthdayInput").value;
    const name = document.getElementById("nameInput").value.trim();
    const email = document.getElementById("emailInput").value.trim().toLowerCase();

    if (!name || !email || !birthday) {
        alert("Your profile details are incomplete. Please go back and check Slide 1.");
        return;
    }

    const userData = {
        name,
        email,
        birthday,
        user_id: user.id,
        age: calculateAgeFromDate(birthday),
        gender,
        user_type: type,
        occupation: type === "student"
            ? "Student"
            : document.getElementById("job").value,
        mood
    };

    try {
        const { error } = await moodDB
            .from("mood_submissions")
            .insert([userData]);

        if (error) throw error;
        showResult();
    } catch (error) {
        console.error("Database insert failed:", error);
        alert("Your mood could not be saved. Please check the Supabase insert permissions and try again.");
    }
}

window.addEventListener("DOMContentLoaded", () => {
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
    if (emailInput) {
        emailInput.addEventListener("blur", async () => {
            try {
                await lookupUserByEmail(emailInput.value);
            } catch (error) {
                console.error("Email profile lookup error:", error);
            }
        });
    }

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
