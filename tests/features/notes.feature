Feature: Notes in the web application
  As a signed-in person
  I want to write, change and remove notes
  So that the app keeps what I write, and refuses what it cannot keep

  Background:
    Given the web application has a user "editor@example.com"
    And I am signed in to the web application as "editor@example.com"

  Scenario: A note is made, changed and destroyed, after a confirm
    When I create a "note" in the web application with:
      | Title | The quiet garden               |
      | Body  | Lavender along the north wall. |
    Then the web application should say "Note was successfully created."
    When I edit the "note" "The quiet garden" in the web application with:
      | Title | The quiet garden, in June |
    Then the web application should say "Note was successfully updated."
    When I destroy the "note" "The quiet garden, in June" in the web application and cancel
    Then the web application should list the "note" "The quiet garden, in June"
    When I destroy the "note" "The quiet garden, in June" in the web application and confirm
    Then the web application should say "Note was successfully destroyed."
    And the web application should not list the "note" "The quiet garden, in June"
    And the web application should have sent no request outside its address

  Scenario: A note without a title is refused
    When I try to create a "note" in the web application with:
      | Title |                     |
      | Body  | A note with no name. |
    Then the web application should show the error "Title can't be blank"
    And the web application should show the error "1 error prohibited this note from being saved"
