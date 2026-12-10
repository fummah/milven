import * as React from 'react';
import { Controller, FormProvider, useFormContext, useFormState } from 'react-hook-form';

import { cn } from '@/lib/utils';
import { Label } from './label';

const Form = FormProvider;

const FormFieldContext = React.createContext({});
const FormItemContext = React.createContext({});

function getByPath(object, path) {
	return String(path)
		.split('.')
		.reduce((value, key) => (value == null ? undefined : value[key]), object);
}

export function FormField(props) {
	return (
		<FormFieldContext.Provider value={{ name: props.name }}>
			<Controller {...props} />
		</FormFieldContext.Provider>
	);
}

export function useFormField() {
	const fieldContext = React.useContext(FormFieldContext);
	const itemContext = React.useContext(FormItemContext);
	const { getFieldState } = useFormContext();
	const formState = useFormState({ name: fieldContext.name });
	const fieldState = getFieldState(fieldContext.name, formState);

	if (!fieldContext) {
		throw new Error('useFormField should be used within <FormField>');
	}

	const { id } = itemContext;
	return {
		id,
		name: fieldContext.name,
		formItemId: `${id}-form-item`,
		formDescriptionId: `${id}-form-item-description`,
		formMessageId: `${id}-form-item-message`,
		...fieldState
	};
}

export const FormItem = React.forwardRef(({ className, ...props }, ref) => {
	const id = React.useId();
	return (
		<FormItemContext.Provider value={{ id }}>
			<div ref={ref} className={cn('space-y-1.5', className)} {...props} />
		</FormItemContext.Provider>
	);
});
FormItem.displayName = 'FormItem';

export const FormLabel = React.forwardRef(({ className, ...props }, ref) => {
	const { error, formItemId } = useFormField();
	return <Label ref={ref} htmlFor={formItemId} className={cn(error && 'text-[#dc2626]', className)} {...props} />;
});
FormLabel.displayName = 'FormLabel';

export const FormControl = React.forwardRef(({ ...props }, ref) => {
	const { error, formItemId, formDescriptionId, formMessageId } = useFormField();
	return (
		<div
			ref={ref}
			id={formItemId}
			aria-describedby={!error ? formDescriptionId : `${formDescriptionId} ${formMessageId}`}
			aria-invalid={Boolean(error)}
			{...props}
		/>
	);
});
FormControl.displayName = 'FormControl';

export const FormDescription = React.forwardRef(({ className, ...props }, ref) => {
	const { formDescriptionId } = useFormField();
	return <p ref={ref} id={formDescriptionId} className={cn('text-xs text-muted-foreground', className)} {...props} />;
});
FormDescription.displayName = 'FormDescription';

export const FormMessage = React.forwardRef(({ className, children, ...props }, ref) => {
	const { error, formMessageId } = useFormField();
	const body = error ? String(getByPath(error, 'message') || '') : children;
	if (!body) return null;
	return (
		<p ref={ref} id={formMessageId} className={cn('text-xs font-medium text-[#dc2626]', className)} {...props}>
			{body}
		</p>
	);
});
FormMessage.displayName = 'FormMessage';

export { Form };
