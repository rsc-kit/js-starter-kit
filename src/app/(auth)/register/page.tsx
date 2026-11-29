import type { Metadata } from "@rsc-kit/core/metadata";
import AuthLayout from "@/layouts/auth-layout";
import { authFeatures } from "@/lib/shared";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Register" };

export default function Register() {
    const { passwordRules } = authFeatures;

    return (
        <AuthLayout
            title="Create an account"
            description="Enter your details below to create your account"
        >
            <RegisterForm passwordRules={passwordRules} />
        </AuthLayout>
    );
}
