// Countdown timer
function updateCountdown() {
    const countdowns = [document.getElementById('countdown'), document.getElementById('countdown2')];
    let time = 33102; // 09:11:42
    
    const interval = setInterval(() => {
        time--;
        const hours = Math.floor(time / 3600);
        const minutes = Math.floor((time % 3600) / 60);
        const seconds = time % 60;
        
        const display = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
        
        countdowns.forEach(el => {
            if (el) el.textContent = display;
        });
        
        if (time <= 0) time = 86400;
    }, 1000);
}

// Toggle between monthly and semester pricing
function togglePlan(plan, period) {
    const monthlyDiv = document.getElementById(`${plan}-monthly`);
    const semesterDiv = document.getElementById(`${plan}-semester`);
    const ctaButton = document.getElementById(`${plan}-btn`);

    // Buscar botões dentro do card correto
    let card;
    if (plan === 'individual') {
        card = document.querySelector('.pricing-card:not(.featured)');
    } else if (plan === 'office') {
        card = document.querySelector('.pricing-card.featured');
    }

    const buttons = card ? card.querySelectorAll('.plan-toggle button') : [];

    // Links do Stripe com código promocional
    const links = {
        individual: {
            monthly: 'https://buy.stripe.com/4gM14neV4aw41HhcDD6AM00?prefilled_promo_code=LAUNCH50',
            semester: 'https://buy.stripe.com/fZubJ1aEO6fOeu39rr6AM03?prefilled_promo_code=LAUNCH50'
        },
        office: {
            monthly: 'https://buy.stripe.com/4gMbJ16oy9s0gCbavv6AM02?prefilled_promo_code=LAUNCH50',
            semester: 'https://buy.stripe.com/aFa5kD14e0VuadNeLL6AM01?prefilled_promo_code=LAUNCH50'
        }
    };

    if (period === 'monthly') {
        if (monthlyDiv) monthlyDiv.style.display = 'block';
        if (semesterDiv) semesterDiv.style.display = 'none';
        if (buttons[0]) buttons[0].classList.add('active');
        if (buttons[1]) buttons[1].classList.remove('active');

        if (ctaButton) {
            ctaButton.href = links[plan].monthly;
            ctaButton.textContent = plan === 'individual' ? '🚀 Começar Agora - Mensal' : '🏢 Contratar para Escritório - Mensal';
        }
    } else {
        if (monthlyDiv) monthlyDiv.style.display = 'none';
        if (semesterDiv) semesterDiv.style.display = 'block';
        if (buttons[0]) buttons[0].classList.remove('active');
        if (buttons[1]) buttons[1].classList.add('active');

        if (ctaButton) {
            ctaButton.href = links[plan].semester;
            ctaButton.textContent = plan === 'individual' ? '🚀 Começar Agora - Semestral' : '🏢 Contratar para Escritório - Semestral';
        }
    }
}

// Calculadora de economia
function updateTimeCalculator() {
    const xmlsInput = document.getElementById('xmls-input');
    if (!xmlsInput) return;

    // Dados reais do modo fast: 429 XMLs em 4 minutos e 7 segundos = 247 segundos
    const proSpeed = 429 / 247; // XMLs por segundo ≈ 1.737
    // Manual: 1.5s download + 15s organização = 16.5s por XML
    const manualTimePerXml = 16.5; // segundos por XML

    function calculate() {
        let xmls = parseInt(xmlsInput.value) || 0;
        if (xmls < 0) xmls = 0;

        const manualSeconds = xmls * manualTimePerXml;
        const proSeconds = xmls / proSpeed;

        const manualHours = Math.floor(manualSeconds / 3600);
        const manualMinutes = Math.floor((manualSeconds % 3600) / 60);
        const manualSecs = Math.floor(manualSeconds % 60);
        document.getElementById('manual-time').textContent = 
            manualHours > 0 ? `${manualHours}h ${manualMinutes}m ${manualSecs}s` :
            manualMinutes > 0 ? `${manualMinutes}m ${manualSecs}s` :
            `${manualSecs}s`;

        const proMinutes = Math.floor(proSeconds / 60);
        const proSecs = Math.floor(proSeconds % 60);
        document.getElementById('pro-time').textContent = 
            proMinutes > 0 ? `${proMinutes}m ${proSecs}s` : `${proSecs}s`;

        const savedSeconds = manualSeconds - proSeconds;
        const savedHours = Math.floor(savedSeconds / 3600);
        const savedMinutes = Math.floor((savedSeconds % 3600) / 60);
        const savedSecs = Math.floor(savedSeconds % 60);
        document.getElementById('saved-time').textContent = 
            savedHours > 0 ? `${savedHours}h ${savedMinutes}m ${savedSecs}s` :
            savedMinutes > 0 ? `${savedMinutes}m ${savedSecs}s` :
            `${savedSecs}s`;
    }

    xmlsInput.addEventListener('input', calculate);
    calculate(); // inicializa
}

// Adicionar event listeners aos botões de toggle
document.addEventListener('DOMContentLoaded', function() {
    // Selecionar todos os botões de toggle
    document.querySelectorAll('.plan-toggle button').forEach(button => {
        button.addEventListener('click', function() {
            const plan = this.getAttribute('data-plan');
            const period = this.getAttribute('data-period');
            togglePlan(plan, period);
        });
    });

    // Inicializar os CTAs com os links mensais padrão
    togglePlan('individual', 'monthly');
    togglePlan('office', 'monthly');

    // FAQ toggle
    document.querySelectorAll('.faq-item').forEach(item => {
        const question = item.querySelector('.faq-question');
        question.addEventListener('click', () => {
            // Close other items
            document.querySelectorAll('.faq-item').forEach(other => {
                if (other !== item) {
                    other.classList.remove('active');
                }
            });
            // Toggle current item
            item.classList.toggle('active');
        });
    });

    // Smooth scroll for anchor links
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            if (this.getAttribute('href') === '#') return;
            
            e.preventDefault();
            const targetId = this.getAttribute('href');
            const targetElement = document.querySelector(targetId);
            
            if (targetElement) {
                window.scrollTo({
                    top: targetElement.offsetTop - 80,
                    behavior: 'smooth'
                });
            } else {
                // For now, scroll to pricing section if checkout not found
                const pricingSection = document.querySelector('.pricing-container');
                if (pricingSection) {
                    window.scrollTo({
                        top: pricingSection.offsetTop - 100,
                        behavior: 'smooth'
                    });
                }
            }
        });
    });

    // Initialize countdown
    updateCountdown();

    // Initialize time calculator
    updateTimeCalculator();
});