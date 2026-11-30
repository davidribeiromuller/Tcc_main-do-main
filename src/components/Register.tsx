import React, { useState } from "react";
import { motion } from "motion/react";
import { User2, Mail, Lock, Calendar, Users, Building, ArrowLeft, Phone, AtSign, BadgeCheck, GraduationCap } from "lucide-react";
import { SCHOOLS_LIST } from "../lib/schools.ts";
import { fetchJsonApi } from "../lib/staticHosting.ts";
import { validateSchoolRegistration } from "../lib/schoolAccountValidation.ts";

interface RegisterProps {
  onRegister: (data: {
    nome: string;
    email: string;
    password?: string;
    /** Removido do cadastro: era usado para validar e hoje é só um campo livre no banco. */
    cpf?: string;
    phone: string;
    /** "escola" = conta escolar; "app" = pessoa física que assina o app. */
    vinculo?: "escola" | "app";
    birthdate: string;
    gender: string;
    role: string;
    institution: string;
    matricula?: string;
    personalEmail?: string;
  }) => Promise<{ success: boolean; error?: string; fieldErrors?: Record<string, string> } | void> | void;
  onNavigate: (screen: string) => void;
  isLoading?: boolean;
  registerError?: string | null;
}

export default function Register({ 
  onRegister, 
  onNavigate,
  isLoading = false,
  registerError = null
}: RegisterProps) {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [birthdate, setBirthdate] = useState("");
  const [gender, setGender] = useState("");
  const [institution, setInstitution] = useState(SCHOOLS_LIST[0]);
  const [role, setRole] = useState("Aluno");
  const [personalEmail, setPersonalEmail] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  /**
   * Perfil da conta. Antes era fixo em "Aluno", o que obrigava todo mundo a
   * entrar como aluno — inclusive quem só trabalha na escola.
   */
  const [perfil, setPerfil] = useState<"Aluno" | "Funcionário ADM">("Aluno");
  /**
   * DDI do celular. Sem isso, "41 99511-9914" virava o número internacional
   * "41995119914", que não é um destino válido para a verificação.
   */
  const [ddi, setDdi] = useState("55");

  const [currentStep, setCurrentStep] = useState<1 | 2>(1);
  const [isCheckingEmail, setIsCheckingEmail] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [emailError, setEmailError] = useState(false);

  /**
   * E-mail institucional ou pessoal?
   *
   * A regra antiga recusava Gmail/Hotmail no cadastro. Isso travava justamente
   * quem quer usar o app sem pertencer a uma escola. Agora os dois entram: o
   * institucional segue o fluxo escolar; o pessoal cria conta de aplicativo,
   * que só passa a valer com uma assinatura ativa.
   */
  const emailNormalizado = email.trim().toLowerCase();
  const emailPareceValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalizado);
  const emailEhInstitucional =
    emailPareceValido &&
    (emailNormalizado.endsWith(".edu.br") ||
      emailNormalizado.includes("@escola.") ||
      emailNormalizado.includes(".pr.gov.br") ||
      emailNormalizado.includes(".gov.br"));

  React.useEffect(() => {
    if (registerError) {
      setError(registerError);
    }
  }, [registerError]);

  // Clear errors as soon as the user corrects the email
  const handleEmailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEmail(e.target.value);
    if (emailError) setEmailError(false);
    if (error) setError("");
  };

  // Smart Phone Formatting (+XX XX X XXXX-XXXX or (XX) XXXXX-XXXX)
  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    const isInternational = val.startsWith("+");
    let clean = val.replace(/\D/g, "");
    
    if (isInternational || clean.length > 11) {
      if (clean.length > 13) clean = clean.slice(0, 13);
      let res = "+";
      if (clean.length > 0) {
        res += clean.substring(0, 2);
      }
      if (clean.length > 2) {
        res += " " + clean.substring(2, 4);
      }
      if (clean.length > 4) {
        res += " " + clean.substring(4, 5);
      }
      if (clean.length > 5) {
        res += " " + clean.substring(5, 9);
      }
      if (clean.length > 9) {
        res += "-" + clean.substring(9, 13);
      }
      setPhone(res);
    } else {
      if (clean.length > 11) clean = clean.slice(0, 11);
      let res = "";
      if (clean.length > 0) {
        res += "(" + clean.substring(0, 2);
      }
      if (clean.length > 2) {
        res += ") " + clean.substring(2, 7);
      }
      if (clean.length > 7) {
        res += "-" + clean.substring(7, 11);
      }
      setPhone(res);
    }
  };

  // Apply date mask
  const handleBirthdateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value.replace(/\D/g, "");
    if (value.length > 8) value = value.slice(0, 8);
    
    if (value.length > 4) {
      value = value.replace(/(\d{2})(\d{2})(\d{4})/, "$1/$2/$3");
    } else if (value.length > 2) {
      value = value.replace(/(\d{2})(\d{1,2})/, "$1/$2");
    }
    setBirthdate(value);
  };

  const handleNext = async () => {
    setError("");
    setEmailError(false);

    const cleanNome = nome.trim();
    if (!cleanNome) {
      setError("Por favor, preencha o seu nome completo!");
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !emailPareceValido) {
      setError("Informe um endereço de e-mail válido.");
      setEmailError(true);
      return;
    }

    if (!password || password.length < 3) {
      setError("Por favor, defina uma senha de pelo menos 3 caracteres!");
      return;
    }

    /*
      O CPF saiu do cadastro. Ele era pedido "para evitar spam", mas spam não
      se evita com um número que pode ser inventado — e o campo ainda travava
      o cadastro quando o dígito verificador não batia. A verificação real
      passa a ser o telefone, confirmado por código.
    */
    const cleanPhoneDigits = phone.replace(/\D/g, "");
    if (cleanPhoneDigits.length < 10) {
      setError("Informe um celular com DDD — ele será confirmado por código.");
      return;
    }

    try {
      setIsCheckingEmail(true);
      
      // 1. Check email uniqueness
      let existsEmailOnServer = false;
      try {
        const checkRes = await fetchJsonApi(`/api/auth/check-email?email=${encodeURIComponent(cleanEmail)}`);
        if (checkRes && checkRes.ok) {
          const checkData = await checkRes.json();
          if (checkData && checkData.exists === true) {
            existsEmailOnServer = true;
          }
        }
      } catch (e) {
        console.warn("Verificação de email offline/indisponível:", e);
      }

      if (existsEmailOnServer) {
        setError("Este e-mail já está cadastrado no sistema escolar. Você pode entrar na sua conta ou redefinir sua senha.");
        setEmailError(true);
        return;
      }

      // 2. Check phone uniqueness only if phone provided
      if (cleanPhoneDigits.length >= 8) {
        let existsPhoneOnServer = false;
        try {
          const phoneCheckRes = await fetchJsonApi(`/api/auth/check-phone?phone=${encodeURIComponent(cleanPhoneDigits)}`);
          if (phoneCheckRes && phoneCheckRes.ok) {
            const phoneData = await phoneCheckRes.json();
            if (phoneData && phoneData.exists === true) {
              existsPhoneOnServer = true;
            }
          }
        } catch (e) {
          console.warn("Verificação de telefone offline:", e);
        }

        if (existsPhoneOnServer) {
          setError("Este número de telefone celular já está em uso em outra conta escolar. Caso já tenha cadastro, recupere o acesso.");
          return;
        }
      }
    } catch (err) {
      console.log("Validação preliminar concluída:", err);
    } finally {
      setIsCheckingEmail(false);
    }

    setCurrentStep(2);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setFieldErrors({});

    if (!birthdate) {
      setError("Por favor, insira sua data de nascimento!");
      return;
    }

    // Validação do vínculo escolar antes de enviar: CPF com dígito verificador,
    // matrícula, e-mail institucional, e-mail pessoal e senha provisória.
    const erros = validateSchoolRegistration({
      nome,
      email,
      birthdate,
      personalEmail,
      password,
      institution: institution || SCHOOLS_LIST[0] || "",
      role: perfil,
    });

    if (Object.keys(erros).length > 0) {
      setFieldErrors(erros);
      setError("Confira os campos destacados para concluir o cadastro.");
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await onRegister({
        nome: nome.trim(),
        email: email.trim().toLowerCase(),
        password,
        phone: `${ddi}${phone.replace(/\D/g, "")}`,
        birthdate: birthdate.trim(),
        gender: gender || "Não informado",
        role: perfil,
        vinculo: emailEhInstitucional ? "escola" : "app",
        institution: institution || SCHOOLS_LIST[0] || "Escola estadual Helena Wysocki",
        matricula: "",
        personalEmail: personalEmail.trim().toLowerCase(),
      } as any);

      if (res && res.success === false && res.error) {
        setError(res.error);
        if ((res as any).fieldErrors) setFieldErrors((res as any).fieldErrors);
      }
    } catch (submitErr: any) {
      setError(submitErr?.message || "Erro ao realizar o cadastro. Tente novamente.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col touch-scroll px-4 py-5 sm:p-6 text-brand-text-light dark:text-brand-text-dark max-w-md mx-auto w-full md:py-8 min-h-[100dvh]"
    >
      <div className="my-auto py-2 sm:py-4">
        <div className="flex items-center gap-3 my-4">
        <button
          onClick={() => currentStep === 2 ? setCurrentStep(1) : onNavigate("login")}
          className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-brand-card-dark text-slate-600 dark:text-brand-text-dark"
        >
          <ArrowLeft size={18} />
        </button>
        <span className="text-sm font-mono text-slate-400">Passo {currentStep} de 2</span>
      </div>

      <div className="mb-6">
        <h2 className="text-2xl font-display font-bold tracking-tight">Criar sua conta</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Informe seus dados escolares para ativar sua credencial
        </p>
      </div>

      {error && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-5 p-4 rounded-xl bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 text-xs font-medium flex items-start gap-3"
        >
          <span className="shrink-0 w-5 h-5 rounded-full bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-300 flex items-center justify-center font-bold text-xs">!</span>
          <div className="flex-1">
            <p className="font-semibold text-slate-800 dark:text-slate-200">Atenção</p>
            <p className="mt-0.5 leading-relaxed">{error}</p>
            {(error.includes("já está") || emailError) && (
              <div className="mt-2.5 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate("login")}
                  className="text-xs font-bold text-brand-primary dark:text-brand-accent hover:underline flex items-center gap-1 cursor-pointer"
                >
                  Ir para login →
                </button>
                <span className="text-slate-300 dark:text-slate-700">•</span>
                <button
                  type="button"
                  onClick={() => onNavigate("recovery")}
                  className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  Recuperar senha
                </button>
              </div>
            )}
          </div>
          <button 
            type="button" 
            onClick={() => setError("")} 
            className="text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 font-bold ml-1 text-sm focus:outline-none"
          >
            ✕
          </button>
        </motion.div>
      )}

      {currentStep === 1 ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">Nome completo</label>
            <div className="relative">
              <User2 className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input
                type="text"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: Hudson W."
                className="w-full h-12 pl-11 pr-4 bg-white dark:bg-brand-card-dark border border-brand-primary rounded-xl focus:ring-2 focus:ring-brand-accent/50 focus:outline-none focus:border-brand-accent text-sm"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">email</label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input
                type="email"
                value={email}
                onChange={handleEmailChange}
                placeholder="nome.sobrenome@escola.pr.gov.br"
                className={`w-full h-12 pl-11 pr-4 bg-white dark:bg-brand-card-dark border ${
                  emailError 
                    ? "border-red-500 dark:border-red-600 focus:ring-red-500/50 focus:border-red-500" 
                    : "border-brand-primary focus:ring-brand-accent/50 focus:border-brand-accent"
                } rounded-xl focus:ring-2 focus:outline-none text-sm`}
              />
            </div>
            {fieldErrors.email ? (
              <span className="text-[11px] text-red-600 dark:text-red-400">{fieldErrors.email}</span>
            ) : (
              <span className="text-[11px] text-slate-400">
                Pode ser o e-mail da escola (aluno@escola.pr.gov.br) ou um e-mail pessoal.
                Com e-mail pessoal a conta é de aplicativo e precisa de assinatura para usar.
              </span>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">Senha provisória</label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 8 caracteres, com letras e números"
                className={`w-full h-12 pl-11 pr-4 bg-white dark:bg-brand-card-dark border rounded-xl focus:ring-2 focus:ring-brand-accent/50 focus:outline-none text-sm ${
                  fieldErrors.password
                    ? "border-red-400 focus:border-red-400"
                    : "border-brand-primary focus:border-brand-accent"
                }`}
              />
            </div>
            {fieldErrors.password && (
              <span className="text-[11px] text-red-600 dark:text-red-400">{fieldErrors.password}</span>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Número de Celular *
            </label>
            <div className="flex gap-2">
              <select
                value={ddi}
                onChange={(e) => setDdi(e.target.value)}
                aria-label="Código do país"
                className="h-12 w-24 px-2 bg-white dark:bg-brand-card-dark border border-brand-primary rounded-xl text-sm focus:ring-2 focus:ring-brand-accent/50 focus:outline-none focus:border-brand-accent"
              >
                <option value="55">+55</option>
                <option value="54">+54</option>
                <option value="351">+351</option>
                <option value="1">+1</option>
              </select>
              <div className="relative flex-1">
                <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  type="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={handlePhoneChange}
                  placeholder="(41) 99999-9999"
                  className="w-full h-12 pl-11 pr-4 bg-white dark:bg-brand-card-dark border border-brand-primary rounded-xl focus:ring-2 focus:ring-brand-accent/50 focus:outline-none focus:border-brand-accent text-sm"
                />
              </div>
            </div>
            <span className="text-[11px] text-slate-400">
              Vamos enviar um código para este número confirmar que ele é seu.
            </span>
          </div>

          {/*
            Perfil da conta. Só aparece "aluno" quando o e-mail é institucional:
            quem usa e-mail pessoal está criando conta de aplicativo, e o papel
            dele na escola não é o que define o acesso — a assinatura é.
          */}
          {emailEhInstitucional && (
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Você entra na escola como
              </label>
              <div className="grid grid-cols-2 gap-2">
                {([
                  { id: "Aluno", rotulo: "Aluno", icone: <GraduationCap size={15} /> },
                  { id: "Funcionário ADM", rotulo: "Funcionário", icone: <BadgeCheck size={15} /> },
                ] as const).map((op) => (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => setPerfil(op.id)}
                    className={`h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                      perfil === op.id
                        ? "bg-brand-primary text-white border-brand-primary"
                        : "bg-white dark:bg-brand-card-dark border-brand-primary/40 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {op.icone}
                    {op.rotulo}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/*
            Deixa claro, antes de continuar, que e-mail pessoal cria conta de
            aplicativo e que o acesso depende de assinatura. Descobrir isso só
            depois de preencher tudo seria uma armadilha.
          */}
          {emailPareceValido && !emailEhInstitucional && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800 p-3">
              <p className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                Conta de aplicativo (e-mail pessoal)
              </p>
              <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5 leading-relaxed">
                Você pode criar a conta e usar o app. O acesso completo fica liberado com uma
                assinatura ativa — sem ela, dá para ver o mural e os eventos, mas não publicar.
              </p>
            </div>
          )}

          <button
            onClick={handleNext}
            type="button"
            disabled={isCheckingEmail}
            className="w-full h-12 mt-6 bg-brand-primary text-white font-semibold rounded-2xl flex items-center justify-center hover:opacity-95 active:scale-98 transition-all shadow-md cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isCheckingEmail ? "Verificando..." : "Continuar"}
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 pb-2">
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">Nascimento</label>
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input
                  type="date"
                  value={birthdate}
                  onChange={(e) => setBirthdate(e.target.value)}
                  className="w-full h-12 pl-9 pr-2 bg-white dark:bg-brand-card-dark border border-brand-primary rounded-xl focus:ring-2 focus:ring-brand-accent/50 focus:outline-none focus:border-brand-accent text-sm"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">Gênero</label>
              <div className="relative">
                <Users className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full h-12 pl-9 pr-2 bg-white dark:bg-brand-card-dark border border-brand-primary rounded-xl focus:ring-2 focus:ring-brand-accent/50 focus:outline-none focus:border-brand-accent text-sm"
                >
                  <option value="">Selecione</option>
                  <option value="Masculino">Masculino</option>
                  <option value="Feminino">Feminino</option>
                  <option value="Outro">Outro</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              E-mail pessoal (recuperação)
            </label>
            <div className="relative">
              <AtSign className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                type="email"
                value={personalEmail}
                onChange={(e) => setPersonalEmail(e.target.value)}
                placeholder="seunome@gmail.com"
                className={`w-full h-12 pl-9 pr-2 bg-white dark:bg-brand-card-dark border rounded-xl focus:ring-2 focus:ring-brand-accent/50 focus:outline-none text-sm ${
                  fieldErrors.personalEmail
                    ? "border-red-400 focus:border-red-400"
                    : "border-brand-primary focus:border-brand-accent"
                }`}
              />
            </div>
            {fieldErrors.personalEmail ? (
              <span className="text-[11px] text-red-600 dark:text-red-400">{fieldErrors.personalEmail}</span>
            ) : (
              <span className="text-[11px] text-slate-400">
                Usado só para recuperar o acesso, caso você esqueça a senha.
              </span>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">Instituição</label>
            <div className="relative">
              <Building className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <select
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                className="w-full h-12 pl-11 pr-4 bg-white dark:bg-brand-card-dark border border-brand-primary rounded-xl focus:ring-2 focus:ring-brand-accent/50 focus:outline-none focus:border-brand-accent text-sm"
              >
                {SCHOOLS_LIST.map((school) => (
                  <option key={school} value={school}>
                    {school}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || isLoading}
            className="w-full h-12 mt-4 bg-brand-accent text-white font-semibold rounded-2xl flex items-center justify-center hover:opacity-95 active:scale-98 transition-all shadow-md cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isSubmitting || isLoading ? "Cadastrando sua conta..." : "Finalizar Cadastro"}
          </button>
        </form>
      )}
      </div>
    </motion.div>
  );
}
