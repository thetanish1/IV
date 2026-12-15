import io
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

class ExcelService:
    @staticmethod
    def generate_applications_excel(applications: list) -> bytes:
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Internship Applications"

        header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
        header_fill = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
        thin_border = Border(
            left=Side(style='thin', color='CBD5E1'),
            right=Side(style='thin', color='CBD5E1'),
            top=Side(style='thin', color='CBD5E1'),
            bottom=Side(style='thin', color='CBD5E1')
        )
        alignment_center = Alignment(horizontal="center", vertical="center")
        alignment_left = Alignment(horizontal="left", vertical="center", wrap_text=False)

        headers = [
            "App ID",
            "Applicant Name",
            "Email Address",
            "Google Auth Email",
            "Phone Number",
            "Domain / Role Track",
            "Duration",
            "College / University",
            "Degree / Major",
            "Year of Study",
            "Technical Skills",
            "Application Status",
            "LinkedIn URL",
            "GitHub URL",
            "Portfolio / Project URL",
            "Resume File",
            "Experience Description",
            "Cover Letter / Notes",
            "Applied Date (UTC)"
        ]
        ws.append(headers)

        for col_num, header in enumerate(headers, 1):
            cell = ws.cell(row=1, column=col_num)
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = alignment_center
            cell.border = thin_border
        
        ws.row_dimensions[1].height = 28

        for row_idx, app in enumerate(applications, 2):
            skills_val = getattr(app, "skills", [])
            skills_str = ", ".join(skills_val) if isinstance(skills_val, list) else str(skills_val or "")
            created_str = app.created_at.strftime("%Y-%m-%d %H:%M:%S") if hasattr(app, 'created_at') and app.created_at else ""

            row_data = [
                app.id,
                app.full_name or "N/A",
                app.email or "N/A",
                getattr(app, "google_email", "") or "",
                app.phone or "N/A",
                getattr(app, "role_preference", "") or "General",
                app.duration or "N/A",
                app.college or "N/A",
                app.degree or "N/A",
                app.year_of_study or "N/A",
                skills_str,
                (app.status or "pending").upper(),
                getattr(app, "linkedin_url", "") or "",
                getattr(app, "github_url", "") or "",
                getattr(app, "portfolio_url", "") or "",
                getattr(app, "resume_filename", "") or "",
                getattr(app, "experience_description", "") or "",
                getattr(app, "cover_letter", "") or "",
                created_str
            ]
            ws.append(row_data)

            for col_idx in range(1, len(headers) + 1):
                cell = ws.cell(row=row_idx, column=col_idx)
                cell.border = thin_border
                if col_idx in [1, 5, 7, 10, 12, 19]:
                    cell.alignment = alignment_center
                else:
                    cell.alignment = alignment_left

        for col in ws.columns:
            max_len = max(len(str(cell.value or '')) for cell in col)
            col_letter = get_column_letter(col[0].column)
            # Cap maximum width to 45 so long descriptions don't make columns too huge
            ws.column_dimensions[col_letter].width = min(max(max_len + 4, 12), 45)

        output = io.BytesIO()
        wb.save(output)
        output.seek(0)
        return output.getvalue()

    @staticmethod
    def generate_payments_excel(payments: list) -> bytes:
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Payments History"

        header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
        header_fill = PatternFill(start_color="0F172A", end_color="0F172A", fill_type="solid")
        thin_border = Border(
            left=Side(style='thin', color='CBD5E1'),
            right=Side(style='thin', color='CBD5E1'),
            top=Side(style='thin', color='CBD5E1'),
            bottom=Side(style='thin', color='CBD5E1')
        )
        alignment_center = Alignment(horizontal="center", vertical="center")
        alignment_left = Alignment(horizontal="left", vertical="center")
        alignment_right = Alignment(horizontal="right", vertical="center")

        headers = ["Payment ID", "Order ID", "Student Email", "Amount (INR)", "Status", "Registration ID", "Timestamp"]
        ws.append(headers)

        for col_num in range(1, len(headers) + 1):
            cell = ws.cell(row=1, column=col_num)
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = alignment_center
            cell.border = thin_border

        ws.row_dimensions[1].height = 26

        for row_idx, pmt in enumerate(payments, 2):
            created_str = pmt.created_at.strftime("%Y-%m-%d %H:%M:%S") if hasattr(pmt, 'created_at') and pmt.created_at else ""

            row_data = [
                pmt.payment_id or "N/A",
                pmt.order_id,
                pmt.student_email,
                pmt.amount_inr,
                pmt.status.upper(),
                pmt.registration_id or "N/A",
                created_str
            ]
            ws.append(row_data)

            for col_idx in range(1, len(headers) + 1):
                cell = ws.cell(row=row_idx, column=col_idx)
                cell.border = thin_border
                if col_idx == 4:
                    cell.alignment = alignment_right
                    cell.number_format = '#,##0'
                elif col_idx in [1, 2, 5, 6, 7]:
                    cell.alignment = alignment_center
                else:
                    cell.alignment = alignment_left

        for col in ws.columns:
            max_len = max(len(str(cell.value or '')) for cell in col)
            col_letter = get_column_letter(col[0].column)
            ws.column_dimensions[col_letter].width = max(max_len + 4, 14)

        output = io.BytesIO()
        wb.save(output)
        output.seek(0)
        return output.getvalue()

    @staticmethod
    def generate_offer_letters_excel(records: list) -> bytes:
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Offer Letter Requests"

        header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
        header_fill = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
        thin_border = Border(
            left=Side(style='thin', color='CBD5E1'),
            right=Side(style='thin', color='CBD5E1'),
            top=Side(style='thin', color='CBD5E1'),
            bottom=Side(style='thin', color='CBD5E1')
        )
        alignment_center = Alignment(horizontal="center", vertical="center")
        alignment_left = Alignment(horizontal="left", vertical="center")

        headers = [
            "Reference Code",
            "Student Name",
            "Email ID",
            "Phone Number",
            "Alternate Phone",
            "Date of Birth",
            "Gender",
            "Student Address",
            "City",
            "State",
            "PIN Code",
            "College UID",
            "College Name",
            "College Address",
            "Degree & Branch",
            "Year of Study",
            "CGPA / %",
            "TPO / HOD Name",
            "TPO Email",
            "Internship Domain",
            "Duration",
            "Start Date",
            "End Date",
            "Mode",
            "Program Type",
            "Passport Photo URL",
            "Resume File",
            "LinkedIn URL",
            "GitHub URL",
            "Skills",
            "Status",
            "Offer Letter No.",
            "Submitted At (UTC)",
        ]
        ws.append(headers)

        for col_num in range(1, len(headers) + 1):
            cell = ws.cell(row=1, column=col_num)
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = alignment_center
            cell.border = thin_border

        ws.row_dimensions[1].height = 28

        for row_idx, rec in enumerate(records, 2):
            created_str = rec.created_at.strftime("%Y-%m-%d %H:%M:%S") if getattr(rec, "created_at", None) else ""
            row_data = [
                getattr(rec, "reference_code", "") or f"#{rec.id}",
                rec.full_name or "",
                rec.email or "",
                rec.phone or "",
                getattr(rec, "alternate_phone", "") or "",
                getattr(rec, "date_of_birth", "") or "",
                getattr(rec, "gender", "") or "",
                rec.student_address or "",
                rec.city or "",
                rec.state or "",
                rec.pincode or "",
                rec.college_uid or "",
                rec.college_name or "",
                rec.college_address or "",
                rec.degree_branch or "",
                rec.year_of_study or "",
                getattr(rec, "cgpa", "") or "",
                getattr(rec, "tpo_name", "") or "",
                getattr(rec, "tpo_email", "") or "",
                rec.internship_domain or "",
                rec.duration or "",
                rec.start_date or "",
                rec.end_date or "",
                rec.internship_mode or "",
                getattr(rec, "program_type", "") or "",
                rec.passport_photo_url or "",
                rec.resume_filename or "",
                getattr(rec, "linkedin_url", "") or "",
                getattr(rec, "github_url", "") or "",
                getattr(rec, "skills", "") or "",
                (rec.status or "pending").upper(),
                getattr(rec, "offer_letter_number", "") or "",
                created_str,
            ]
            ws.append(row_data)

            for col_idx in range(1, len(headers) + 1):
                cell = ws.cell(row=row_idx, column=col_idx)
                cell.border = thin_border
                if col_idx in [1, 4, 6, 7, 11, 12, 21, 22, 23, 31, 33]:
                    cell.alignment = alignment_center
                else:
                    cell.alignment = alignment_left

        for col in ws.columns:
            max_len = max(len(str(cell.value or '')) for cell in col)
            col_letter = get_column_letter(col[0].column)
            ws.column_dimensions[col_letter].width = min(max(max_len + 4, 14), 45)

        output = io.BytesIO()
        wb.save(output)
        output.seek(0)
        return output.getvalue()

excel_service = ExcelService()
